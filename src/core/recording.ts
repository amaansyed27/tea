import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { TeaError } from "./errors.ts";
import type { Camera } from "./surface.ts";

const execute = promisify(execFile);
const ffmpeg = () => process.env.TEA_FFMPEG || "ffmpeg";
export async function hasFfmpeg() {
  try {
    await execute(ffmpeg(), ["-version"], { windowsHide: true, timeout: 8000 });
    return true;
  } catch {
    return false;
  }
}
const MAX_MS = 60 * 60 * 1000;
/** An app may vanish for a while, for example during a restart. Longer than this ends the video. */
const MAX_GAP_MS = 45 * 1000;
const clock = (ms: number) => {
  const cs = Math.max(0, Math.round(ms / 10));
  const two = (n: number) => String(n).padStart(2, "0");
  return `${Math.floor(cs / 360000)}:${two(Math.floor(cs / 6000) % 60)}:${two(Math.floor(cs / 100) % 60)}.${two(cs % 100)}`;
};
export function captions(
  marks: { ms: number; label: string }[],
  duration: number,
  size: { width: number; height: number; bar: number },
) {
  const limit = Math.floor((size.width - 32) / 9.5);
  const rows = marks.map((m, i) => {
    const text = m.label.replace(/[{}\\\s]+/g, " ").trim();
    const end = marks[i + 1]?.ms ?? duration;
    return `Dialogue: 0,${clock(m.ms)},${clock(end)},Step,,0,0,0,,${text.length > limit ? text.slice(0, limit - 1) + "…" : text}`;
  });
  return `[Script Info]
ScriptType: v4.00+
PlayResX: ${size.width}
PlayResY: ${size.height + size.bar}

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, OutlineColour, BackColour, Bold, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV
Style: Step,Segoe UI,20,&H00F5F8FC,&H00000000,&H00000000,0,1,0,0,1,16,16,11

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
${rows.join("\n")}
`;
}
/** A silent MP4 of one app, with each step written underneath. */
export class Recording {
  private frames: { ms: number; file: string }[] = [];
  private marks: { ms: number; label: string }[] = [];
  private last?: Buffer;
  private size = { width: 0, height: 0 };
  private began = 0;
  private lost = 0;
  private pausedAt = 0;
  private failingSince = 0;
  private timer?: ReturnType<typeof setTimeout>;
  private pending?: Promise<void>;
  private running = false;
  private issue = "";
  private folder: string;
  private dir: string;
  private camera: Camera;
  private period: number;
  constructor(dir: string, camera: Camera, fps: number) {
    this.dir = dir;
    this.folder = join(dir, "frames");
    this.camera = camera;
    this.period = 1000 / fps;
  }
  get paused() {
    return this.pausedAt > 0;
  }
  elapsed() {
    return Math.round(
      (this.pausedAt || performance.now()) - this.began - this.lost,
    );
  }
  status() {
    return {
      recording: this.running && !this.paused && !this.issue,
      paused: this.paused,
      elapsedMs: this.elapsed(),
      ...(this.issue && { issue: this.issue }),
    };
  }
  async start() {
    if (!(await hasFfmpeg()))
      throw new TeaError(
        "not_installed",
        "Recording needs FFmpeg",
        "Install FFmpeg or set TEA_FFMPEG, or continue without record.",
      );
    mkdirSync(this.folder, { recursive: true });
    this.began = performance.now();
    this.running = true;
    try {
      this.keep(await this.camera.grab(), 0);
    } catch (e) {
      this.running = false;
      this.camera.stop();
      rmSync(this.folder, { recursive: true, force: true });
      throw e;
    }
    this.next(this.period);
    return this.status();
  }
  private keep(data: Buffer, ms: number) {
    // A still screen costs nothing: the previous frame just lasts longer.
    if (this.last?.equals(data)) return;
    this.last = data;
    this.size.width = Math.max(this.size.width, data.readUInt32BE(16));
    this.size.height = Math.max(this.size.height, data.readUInt32BE(20));
    const file = this.frames.length + ".png";
    writeFileSync(join(this.folder, file), data);
    this.frames.push({ ms, file });
  }
  private next(wait: number) {
    this.timer = setTimeout(
      () => (this.pending = this.tick()),
      Math.max(1, wait),
    );
  }
  private async tick() {
    const at = performance.now();
    const ms = this.elapsed();
    try {
      const data = await this.camera.grab();
      if (!this.running || this.paused) return;
      this.keep(data, ms);
      this.failingSince = 0;
    } catch (e) {
      if (!this.running || this.paused) return;
      this.failingSince ||= at;
      if (at - this.failingSince > MAX_GAP_MS) {
        this.issue = "Picture lost: " + (e instanceof Error ? e.message : e);
        return;
      }
    }
    if (ms > MAX_MS) {
      this.issue = "Stopped at the 60 minute limit";
      return;
    }
    this.next(this.period - (performance.now() - at));
  }
  mark(label: string) {
    if (!this.running || this.paused) return;
    this.marks.push({ ms: this.elapsed(), label });
  }
  async pause(on: boolean) {
    if (on === this.paused) return this.status();
    if (on) {
      this.pausedAt = performance.now();
      clearTimeout(this.timer);
      await this.pending;
    } else {
      this.lost += performance.now() - this.pausedAt;
      this.pausedAt = 0;
      if (!this.issue) this.next(1);
    }
    return this.status();
  }
  async stop(discard = false) {
    const duration = Math.max(400, this.elapsed());
    this.running = false;
    clearTimeout(this.timer);
    // Let a picture in progress land before its source goes away.
    await this.pending;
    this.camera.stop();
    if (discard) {
      rmSync(this.folder, { recursive: true, force: true });
      return { discarded: true as const };
    }
    const scale = Math.min(1, 1280 / this.size.height);
    const even = (n: number) => Math.ceil(n / 2) * 2;
    const width = even(Math.max(360, this.size.width * scale));
    const height = even(this.size.height * scale);
    const bar = this.marks.length ? 48 : 0;
    const list = this.frames.map(
      (f, i) =>
        `file '${f.file}'\nduration ${Math.max(0.04, ((this.frames[i + 1]?.ms ?? duration) - f.ms) / 1000).toFixed(3)}`,
    );
    writeFileSync(
      join(this.folder, "frames.txt"),
      [...list, `file '${this.frames.at(-1)!.file}'`, ""].join("\n"),
    );
    writeFileSync(
      join(this.folder, "steps.ass"),
      captions(this.marks, duration, { width, height, bar }),
    );
    const fit = `scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2,pad=iw:ih+${bar}:0:0:color=0x191B1D,fps=12`;
    const encode = (filter: string) =>
      execute(
        ffmpeg(),
        [
          ...["-y", "-hide_banner", "-loglevel", "error"],
          ...["-f", "concat", "-safe", "1", "-i", "frames.txt"],
          // The list repeats its last frame, which would otherwise add time.
          ...["-t", (duration / 1000).toFixed(3)],
          ...["-vf", filter, "-c:v", "libx264", "-preset", "veryfast"],
          ...["-crf", "20", "-pix_fmt", "yuv420p", "-movflags", "+faststart"],
          "../session.mp4",
        ],
        { cwd: this.folder, windowsHide: true, timeout: 300000 },
      );
    try {
      // Some FFmpeg builds have no caption support. A plain video beats none.
      await encode(fit + (bar ? ",ass=steps.ass" : "")).catch((e) => {
        if (!bar) throw e;
        return encode(fit);
      });
    } catch (e) {
      return {
        videoError: "Encoding failed. Frames are kept in " + this.folder,
        detail: e instanceof Error ? e.message.slice(-300) : "",
      };
    }
    rmSync(this.folder, { recursive: true, force: true });
    return {
      video: join(this.dir, "session.mp4"),
      videoMs: duration,
      ...(this.issue && { videoError: this.issue }),
    };
  }
}
