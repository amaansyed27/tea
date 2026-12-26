import { execFile } from "node:child_process";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { setTimeout as delay } from "node:timers/promises";
import { named, type AndroidApp } from "../core/config.ts";
import { TeaError } from "../core/errors.ts";
import {
  describe,
  type Launch,
  type Pick,
  type Point,
  type Surface,
} from "../core/surface.ts";

const exec = promisify(execFile);
const keys: Record<string, string> = {
  Enter: "ENTER",
  Escape: "BACK",
  Tab: "TAB",
  ArrowDown: "DPAD_DOWN",
  ArrowUp: "DPAD_UP",
  ArrowLeft: "DPAD_LEFT",
  ArrowRight: "DPAD_RIGHT",
  Backspace: "DEL",
  Space: "SPACE",
};
/** Which package holds the window with focus. A menu or dropdown belongs to the app under it. */
export function focusedPackage(dump: string) {
  const window = dump.match(/mCurrentFocus=Window\{\S+ \S+ ([^}]+)\}/)?.[1];
  if (!window) return undefined;
  if (window.includes("/")) return window.split("/")[0];
  if (window.startsWith("PopupWindow:"))
    return dump.match(/mFocusedApp=ActivityRecord\{\S+ \S+ ([\w.]+)\//)?.[1];
  return undefined;
}
const entities: Record<string, string> = {
  quot: '"',
  apos: "'",
  lt: "<",
  gt: ">",
  amp: "&",
};
const decode = (s: string) =>
  s.replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (all, dec, hex, name) =>
    dec || hex
      ? String.fromCodePoint(parseInt(dec ?? hex, dec ? 10 : 16))
      : (entities[name] ?? all),
  );
function roleOf(type: string, clickable: boolean) {
  const kind = type.split(".").at(-1)!;
  if (/EditText/.test(kind)) return "textbox";
  if (/CheckBox/.test(kind)) return "checkbox";
  if (/Switch|ToggleButton/.test(kind)) return "switch";
  if (/RadioButton/.test(kind)) return "radio";
  if (/Button/.test(kind) || clickable) return "button";
  return /Image/.test(kind) ? "img" : "text";
}
export function parseNodes(xml: string, pkg: string) {
  const nodes = [];
  for (const m of xml.matchAll(/<node\s+([^>]+)>/g)) {
    const a = Object.fromEntries(
      [...m[1].matchAll(/([\w-]+)="([^"]*)"/g)].map((x) => [x[1], x[2]]),
    );
    if (a.package !== pkg || a.password === "true") continue;
    const clickable = a.clickable === "true";
    const label = decode(a.text || a["content-desc"] || "");
    if (!label && !a["resource-id"] && !clickable) continue;
    const [l, t, r, b] = (a.bounds?.match(/-?\d+/g) || []).map(Number);
    nodes.push({
      label,
      id: a["resource-id"],
      role: roleOf(a.class || "", clickable),
      bounds: a.bounds,
      at:
        l >= 0 && t >= 0 && r > l && b > t
          ? { x: Math.floor((l + r) / 2), y: Math.floor((t + b) / 2) }
          : undefined,
      enabled: a.enabled === "true",
      clickable,
      on: a.checked === "true" || a.selected === "true",
    });
  }
  return nodes;
}
function connect(app: AndroidApp) {
  async function adb(...args: string[]) {
    const { stdout } = await exec(
      process.env.TEA_ADB || "adb",
      ["-s", app.serial, ...args],
      {
        windowsHide: true,
        timeout: 20000,
        encoding: "buffer",
        maxBuffer: 16 * 1024 * 1024,
      },
    ).catch((e) => {
      if (e.code === "ENOENT")
        throw new TeaError(
          "not_installed",
          "ADB was not found",
          "Install Android platform tools, or set TEA_ADB to adb.",
        );
      if (/device .*(not found|offline|unauthorized)/.test(e.message))
        throw new TeaError(
          "not_found",
          app.serial + " is not connected",
          "Start the emulator or connect the phone, then check adb devices.",
        );
      throw e;
    });
    return stdout;
  }
  const shell = async (...args: string[]) =>
    (await adb("shell", ...args)).toString().trim();
  async function focused() {
    let seen: string | undefined;
    // Focus is briefly empty while a screen changes.
    for (let i = 0; i < 4; i++) {
      seen = focusedPackage(await shell("dumpsys", "window"));
      if (seen) break;
      await delay(200);
    }
    if (seen !== app.package)
      throw new TeaError(
        "app_gone",
        app.package + " is not in front" + (seen ? ": " + seen + " is" : ""),
        "Use restart to open it again. TEA never touches another app.",
      );
  }
  async function nodes() {
    for (let attempt = 0; attempt < 3; attempt++) {
      await focused();
      const xml = (
        await adb("exec-out", "uiautomator", "dump", "/dev/tty")
      ).toString();
      if (xml.includes("</hierarchy>")) return parseNodes(xml, app.package);
      if (attempt < 2) await delay(400);
    }
    throw new TeaError(
      "not_supported",
      "Android can't list controls while the screen is moving. Take an image and use tea_pointer.",
      "Call tea_observe with image true, then tea_pointer.",
    );
  }
  async function matches(p: Pick) {
    return (await nodes()).filter(
      (n) =>
        n.label === p.name &&
        (!p.role || n.role === p.role) &&
        (!p.id || n.id === p.id),
    );
  }
  async function tap(p: Pick) {
    const found = await matches(p);
    const n = p.nth
      ? found[p.nth - 1]
      : found.length === 1
        ? found[0]
        : undefined;
    if (!n)
      throw found.length
        ? new TeaError(
            "ambiguous",
            found.length + " controls match " + JSON.stringify(p.name),
            "Add the id from the view, or nth from 1.",
          )
        : new TeaError(
            "not_found",
            `No ${p.role ?? "control"} ${JSON.stringify(p.name)} on this screen`,
          );
    if (!n.enabled || !n.at)
      throw new TeaError(
        "not_supported",
        JSON.stringify(p.name) + " is disabled or hidden",
        "Check what the screen needs first.",
      );
    await focused();
    await shell("input", "tap", String(n.at.x), String(n.at.y));
  }
  async function size() {
    const text = (await shell("wm", "size")).split(/\s+/).at(-1)!;
    const [w, h] = text.split("x").map(Number);
    return { w, h };
  }
  async function pointer(from: Point, to?: Point) {
    const { w, h } = await size();
    for (const p of [from, to])
      if (p && (p.x >= w || p.y >= h))
        throw new TeaError(
          "invalid_input",
          `${p.x},${p.y} is outside the ${w}x${h} screen`,
          "Use a point from the latest picture.",
        );
    await focused();
    const at = [from.x, from.y].map(String);
    if (to)
      await shell("input", "swipe", ...at, String(to.x), String(to.y), "350");
    else await shell("input", "tap", ...at);
  }
  async function type(value: string) {
    if (!/^[\x20-\x7e]*$/.test(value))
      throw new TeaError(
        "not_supported",
        "Android typing supports plain ASCII text",
        "Use letters, digits and common symbols.",
      );
    await shell("input", "keycombination", "113", "29");
    await shell("input", "keyevent", "KEYCODE_DEL");
    if (value)
      await shell(
        "input",
        "text",
        "'" + value.replaceAll("'", "'\\''").replaceAll(" ", "%s") + "'",
      );
  }
  async function launch() {
    const out = await shell(
      ...["am", "start", "-W", "-a", "android.intent.action.MAIN"],
      ...["-c", "android.intent.category.LAUNCHER", "-p", app.package],
    );
    if (/Error:|Exception/.test(out))
      throw new TeaError(
        "not_found",
        app.package + " could not be opened on " + app.serial,
        "Check that it is installed: adb -s SERIAL shell pm list packages.",
      );
    await focused();
  }
  const emulator = /^emulator-\d+$/.test(app.serial);
  async function capture() {
    await focused();
    let image: Buffer;
    if (emulator) {
      const dir = await mkdtemp(join(tmpdir(), "tea-screen-"));
      try {
        await adb("emu", "screenrecord", "screenshot", dir);
        const name = (await readdir(dir)).find((n) => n.endsWith(".png"));
        if (!name) throw Error("Emulator did not return a PNG");
        image = await readFile(join(dir, name));
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
    } else image = await adb("exec-out", "screencap", "-p");
    if (image.toString("hex", 0, 8) !== "89504e470d0a1a0a")
      throw Error("Invalid screenshot");
    return image;
  }
  /** The view shortens "com.app:id/save" to "save". Accept either. */
  const full = <T extends Pick>(p: T): T =>
    p.id && !p.id.includes("/") ? { ...p, id: app.package + ":id/" + p.id } : p;
  return {
    ...{ shell, focused, nodes, size, launch, capture, pointer, type },
    matches: (p: Pick) => matches(full(p)),
    tap: (p: Pick) => tap(full(p)),
    emulator,
  };
}
export async function openAndroid({ app: name }: Launch): Promise<Surface> {
  if (!name)
    throw new TeaError(
      "not_configured",
      "Which Android app?",
      "Name it under apps in tea.json and pass that name as app.",
    );
  const app = named("apps", name);
  if (app.platform !== "android")
    throw new TeaError(
      "invalid_input",
      name + " is an app for " + app.platform,
      "Set target to " + app.platform + ".",
    );
  const d = connect(app);
  await d.launch();
  const api = await d.shell("getprop", "ro.build.version.sdk");
  const { w, h } = await d.size();
  const device = `API ${api}, ${w}x${h}`;
  return {
    info: ["Android", app.package, app.serial, device].join(" · "),
    limits: [(d.emulator ? "Emulator, not a real phone: " : "") + device],
    settleMs: 4000,
    restarts: true,
    view: async () =>
      (await d.nodes())
        .filter((n) => n.label || n.clickable)
        .map((n) =>
          describe({
            ...n,
            name: n.label,
            id: n.id?.split("/").at(-1),
            at: n.at && n.at.x + "," + n.at.y,
          }),
        )
        .join("\n"),
    async act(s) {
      if (s.op === "press") {
        const key = keys[s.key];
        if (!key)
          throw new TeaError(
            "not_supported",
            "Android has no " + s.key + " key",
            "Use one of " + Object.keys(keys).join(", ") + ".",
          );
        await d.focused();
        await d.shell("input", "keyevent", "KEYCODE_" + key);
        return;
      }
      await d.tap(s);
      if (s.op === "fill") await d.type(s.value);
    },
    async read(p) {
      const found = await d.matches(p);
      const kept = p.nth ? found.slice(p.nth - 1, p.nth) : found;
      return { count: kept.length, value: kept[0]?.label };
    },
    shot: d.capture,
    camera: async () => ({ grab: d.capture, stop: () => {} }),
    pointer: d.pointer,
    async scroll(deltaY, at) {
      const x = at?.x ?? Math.round(w / 2);
      const y = at?.y ?? Math.round(h * (deltaY > 0 ? 0.65 : 0.3));
      const to = Math.min(h - 150, Math.max(150, y - deltaY));
      await d.pointer({ x, y }, { x, y: to });
    },
    // A stopped app opens on its first screen next time.
    close: async () => void (await d.shell("am", "force-stop", app.package)),
  };
}
