import { devices } from "../surfaces/playwright.ts";
import { mkdtempSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { openSurface, type Target } from "../surfaces/index.ts";
import { TeaError, firstLine } from "./errors.ts";
import { Journal } from "./journal.ts";
import { Recording } from "./recording.ts";
import { render } from "./report.ts";
import { MAX_STEPS, title, type Step } from "./step.ts";
import type { Camera, Pick, Surface } from "./surface.ts";
import { page as pageOf, update } from "./view.ts";

export type Finding = {
  title: string;
  kind: string;
  severity: number;
  saw: string;
  expected?: string;
  dropped?: string;
  image?: string;
  videoMs?: number;
};
export type Goal = { goal: string; outcome?: string; note?: string };
export type Options = {
  manual?: boolean;
  headed?: boolean;
  url?: string;
  emulation?: string;
  app?: string;
};
/** Problems the app itself reported while it was being used. */
const APP_ERRORS = ["page error", "HTTP error", "console error"];
const PROFILED: Target[] = ["electron", "extension"];

/** One app under test, from open to verdict. The CLI and MCP server both use this. */
export class Session {
  readonly target: Target;
  readonly journal: Journal;
  readonly profile: string;
  readonly headed: boolean;
  readonly options: Options;
  manual: boolean;
  surface?: Surface;
  recording?: Recording;
  steps: Step[] = [];
  findings: Finding[] = [];
  goals: Goal[] = [];
  checks = 0;
  missed = 0;
  /** False once something happened that saved steps can't repeat. */
  replayable = true;
  failed = false;
  blocked = false;
  /** A step went wrong and nothing has been verified since. */
  private stuck = false;
  private closed = false;
  private seen?: string;
  constructor(target: Target, options: Options = {}) {
    const { manual = false, headed = false, emulation, app } = options;
    const browser = ["web", "fixed", "broken"].includes(target);
    if (emulation && !(browser && Object.hasOwn(devices, emulation)))
      throw new TeaError(
        "invalid_input",
        browser
          ? "Unknown emulation profile " + JSON.stringify(emulation)
          : "Emulation only works on web pages",
        "Find an exact name with tea_profiles.",
      );
    if (app && !["windows", "android"].includes(target))
      throw new TeaError(
        "invalid_input",
        "Only windows and android targets take an app name",
        "Leave app out, or set target to windows or android.",
      );
    if (options.url && target !== "web")
      throw new TeaError(
        "invalid_input",
        "Only the web target takes a url",
        "Leave url out, or set target to web.",
      );
    this.target = target;
    this.options = options;
    this.manual = manual;
    this.headed = headed || manual;
    this.journal = new Journal(app || target);
    this.profile = PROFILED.includes(target)
      ? mkdtempSync(join(tmpdir(), "tea-profile-"))
      : "";
    this.log(
      "start",
      [
        app || target,
        manual ? "manual" : "automated",
        process.platform,
        new Date().toISOString(),
      ].join(" · "),
    );
  }
  get dir() {
    return this.journal.dir;
  }
  get entries() {
    return this.journal.entries;
  }
  get app(): Surface {
    if (!this.surface) throw new TeaError("app_gone", "The app is not open");
    return this.surface;
  }
  get page() {
    if (!this.app.page)
      throw new TeaError(
        "not_supported",
        "This tool needs a web page, and this is a " + this.target + " app",
        "Use tea_observe, tea_act and tea_pointer.",
      );
    return this.app.page;
  }
  log(event: string, detail: string, image?: string) {
    // The video is for people: checks by that name, and no waiting.
    const said = ["visible", "gone", "value"].includes(event) ? "check" : event;
    if (!image && detail && event !== "wait")
      this.recording?.mark(
        said + " · " + detail.replace(/^(button|textbox|text|\w*item) · /, ""),
      );
    return this.journal.add({
      event,
      detail,
      image,
      ...(this.recording && { videoMs: this.recording.elapsed() }),
    });
  }
  async open() {
    this.surface = await openSurface(this.target, {
      ...this.options,
      manual: this.manual,
      headed: this.headed,
      profile: this.profile,
      log: (event, detail) => this.log(event, detail),
    });
    this.log("app", this.surface.info);
  }
  /** Close the app but keep the run, for a restart or an interruption. */
  async stop() {
    const open = this.surface;
    this.surface = undefined;
    await open?.close();
  }

  // Seeing

  async observe(offset = 0) {
    // A moving Android screen has no readable controls, but it still has a picture.
    const view = await this.app.view().catch((e) => {
      if (this.app.page) throw e;
      return "(" + firstLine(e) + ")";
    });
    this.seen = view;
    return pageOf(view, offset);
  }
  /** What a step changed on screen, or the whole view if that is clearer. */
  async react() {
    const before = this.seen;
    await this.observe();
    return update(before, this.seen!);
  }
  async snapshot() {
    const image = "view-" + this.entries.length + ".png";
    writeFileSync(join(this.dir, image), await this.app.shot());
    this.log("capture", "Application view", image);
    return join(this.dir, image);
  }
  /** Errors the app reported since an earlier point in the log. */
  appErrors(since = 0, until?: number) {
    const rows = this.entries
      .slice(since, until)
      .filter((e) => APP_ERRORS.includes(e.event))
      .map((e) => e.event + ": " + e.detail);
    return [...new Set(rows)].slice(0, 5);
  }
  async record(fps = 5) {
    if (this.recording)
      throw new TeaError(
        "session_open",
        "Already recording",
        "Carry on. tea_finish saves it.",
      );
    // A restart replaces the app, so the camera follows whichever one is open.
    let shown: Surface | undefined;
    let camera: Camera | undefined;
    const recording = new Recording(
      this.dir,
      {
        grab: async () => {
          if (shown !== this.app) {
            camera?.stop();
            camera = await this.app.camera();
            shown = this.app;
          }
          return camera!.grab();
        },
        stop: () => camera?.stop(),
      },
      fps,
    );
    const status = await recording.start();
    this.recording = recording;
    return status;
  }
  async stopRecording(discard = false) {
    const recording = this.recording;
    if (!recording)
      throw new TeaError(
        "no_session",
        "Nothing is being recorded",
        "Start with tea_record_start.",
      );
    this.recording = undefined;
    return recording.stop(discard);
  }

  // Doing

  async run(s: Step) {
    if (this.manual || this.closed)
      throw new TeaError("not_allowed", "Input is disabled in this session");
    if (this.steps.length >= MAX_STEPS)
      throw new TeaError(
        "not_allowed",
        "The limit of " + MAX_STEPS + " steps is reached",
        "Call tea_finish and continue in a new session.",
      );
    this.steps.push(s);
    this.log(s.op, title(s, this.target));
    switch (s.op) {
      case "visible":
      case "gone":
      case "value":
        return this.verify(s);
      case "wait":
        await delay(s.ms);
        break;
      case "reload":
        await this.page.reload();
        break;
      case "restart":
        if (!this.app.restarts)
          throw new TeaError(
            "not_supported",
            "Restart needs an app named in tea.json",
            "For a web page use reload.",
          );
        await this.stop();
        await this.open();
        break;
      default:
        // A person gives up on a missing button sooner than a script does.
        await this.app.act(s, this.goals.length ? 3000 : 5000);
        // Slow enough for someone watching the video to follow.
        if (this.recording) await delay(500);
    }
    return "dispatched" as const;
  }
  /** Look until the screen agrees or time is up, since apps save and load late. */
  private async verify(s: Extract<Step, { op: "visible" | "gone" | "value" }>) {
    if (s.op === "gone") return this.verifyGone(s);
    const app = this.app;
    const began = performance.now();
    let found = await app.read(s);
    let appeared = found.count ? began : 0;
    const agrees = () =>
      found.count > 0 && (s.op === "visible" || found.value === s.value);
    const unclear = () => s.op === "value" && found.count > 1 && !s.nth;
    while (!agrees() && !unclear()) {
      const now = performance.now();
      // A field that is there with the wrong text rarely fixes itself.
      if (now - began > app.settleMs || (appeared && now - appeared > 3000))
        break;
      await delay(200);
      found = await app.read(s);
      if (found.count) appeared ||= performance.now();
    }
    let detail =
      s.name + (s.op === "visible" ? " · visible" : " · exact value");
    if (s.op === "value" && !agrees())
      detail += found.count
        ? ` · expected ${s.value.length} characters, received ${found.value?.length ?? 0}`
        : " · not on this screen";
    // Counting whichever came first as the answer would be a guess.
    if (unclear())
      throw new TeaError(
        "ambiguous",
        found.count +
          " controls match " +
          s.role +
          " " +
          JSON.stringify(s.name),
        "Add nth, from 1, in the order of the view.",
      );
    return this.check(agrees(), detail) ? ("pass" as const) : ("fail" as const);
  }
  private async verifyGone(s: Pick) {
    const began = performance.now();
    let absent = 0;
    // A list that is still loading looks empty too, so it has to stay away.
    while (performance.now() - began < this.app.settleMs) {
      if ((await this.app.read(s)).count) absent = 0;
      else absent ||= performance.now();
      if (absent && performance.now() - absent > 1000) break;
      await delay(200);
    }
    const pass = this.check(!!absent, s.name + " · gone");
    return pass ? ("pass" as const) : ("fail" as const);
  }
  /** Count an outcome from any tool toward this run's verdict. */
  check(pass: boolean, detail: string) {
    this.checks++;
    this.failed ||= !pass;
    if (pass) this.stuck = false;
    this.log(pass ? "pass" : "fail", detail);
    return pass;
  }
  /** An action that could not be done. Not a verdict yet: the next step may recover. */
  miss(message: string) {
    this.missed++;
    this.stuck = true;
    this.log("missed", message);
  }
  block(e: unknown) {
    this.blocked = true;
    this.log("blocked", firstLine(e, 200));
  }

  // Ending

  private get verdict() {
    // Saying "pass" next to a reported breakage would mislead whoever reads it.
    const broken = this.findings.some((f) => f.kind === "broken" && !f.dropped);
    if (this.failed || broken) return "fail" as const;
    if (this.blocked || (this.stuck && this.checks)) return "blocked" as const;
    return this.checks ? ("pass" as const) : ("inconclusive" as const);
  }
  /** What this result does not show, so nobody claims more than was tested. */
  private limits(surfaceLimits: string[]) {
    const outside = this.journal.only("blocked request").map((e) => e.detail);
    return [
      ...surfaceLimits,
      ...(this.goals.length
        ? ["An agent did this, not a person. Reproduce each finding."]
        : []),
      ...(this.missed
        ? [
            this.missed +
              " steps did not happen. They say nothing about the app.",
          ]
        : []),
      ...(outside.length
        ? [
            "Requests to other sites were blocked: " +
              outside.slice(0, 5).join(", "),
          ]
        : []),
    ];
  }
  private saveCase() {
    if (
      !this.replayable ||
      !this.steps.length ||
      !["fixed", "broken"].includes(this.target)
    )
      return undefined;
    const path = join(this.dir, "case.json");
    const { emulation } = this.options;
    writeFileSync(
      path,
      JSON.stringify(
        { target: this.target, emulation, steps: this.steps },
        null,
        2,
      ),
    );
    return path;
  }
  async finish(reason = "complete", html = false) {
    if (this.closed) return;
    this.closed = true;
    const surfaceLimits = this.surface?.limits ?? [];
    const { app, url } = this.options;
    const heading = await this.surface?.page?.title().catch(() => "");
    const name = app || heading || url || this.target;
    let film: Awaited<ReturnType<Recording["stop"]>> | undefined;
    if (this.recording) {
      await delay(800);
      film = await this.stopRecording().catch((e) => ({
        videoError: "Recording failed",
        detail: firstLine(e),
      }));
    }
    let cleanupError = false;
    try {
      await this.stop();
      if (this.profile)
        await rm(this.profile, {
          recursive: true,
          force: true,
          maxRetries: 10,
          retryDelay: 150,
        });
    } catch {
      cleanupError = true;
      this.blocked = true;
      this.log("cleanup error", this.profile);
    }
    const { verdict } = this;
    const failures = this.journal
      .only("fail", "blocked", "cleanup error")
      .slice(0, 10);
    this.log(verdict, reason);
    if (this.findings.length || this.goals.length)
      writeFileSync(
        join(this.dir, "findings.json"),
        JSON.stringify({ goals: this.goals, findings: this.findings }, null, 2),
      );
    const findings = this.findings
      .filter((f) => !f.dropped)
      .toSorted((a, b) => b.severity - a.severity);
    const appErrors = this.appErrors();
    const limits = this.limits(surfaceLimits);
    const replay = this.saveCase();
    // People read a blind test, so it always comes with something to open.
    const report =
      html || this.goals.length ? join(this.dir, "report.html") : undefined;
    if (report) writeFileSync(report, render(this, { verdict, limits, name }));
    return {
      verdict,
      ...(verdict === "inconclusive" &&
        !this.goals.length && {
          next: "Nothing was checked. Use visible, gone or value on the outcome before you finish.",
        }),
      ...(this.goals.length &&
        findings.length && {
          next: "Repeat each finding yourself, then give the person the report. It is one file with the video inside.",
        }),
      ...(verdict === "blocked" &&
        !this.blocked && {
          next: "The last step did not happen and nothing was checked after it. Repeat that part.",
        }),
      checks: this.checks,
      ...(this.missed && { missed: this.missed }),
      target: this.target,
      ...(this.options.app && { app: this.options.app }),
      ...(this.options.emulation && { emulation: this.options.emulation }),
      ...(this.goals.length && { goals: this.goals }),
      ...(findings.length && { findings }),
      ...(failures.length && { failures }),
      ...(appErrors.length && { appErrors }),
      ...(limits.length && { limits }),
      elapsedMs: this.journal.elapsed(),
      reason,
      ...film,
      events: this.journal.path,
      ...(report && { report }),
      ...(replay && { replay }),
      ...(cleanupError && { cleanupError }),
    };
  }
}
export type Result = NonNullable<Awaited<ReturnType<Session["finish"]>>>;
