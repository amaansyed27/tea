import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { readFileSync } from "node:fs";
import { z } from "zod";
import { named, type WindowsApp } from "../core/config.ts";
import { TeaError, type Code } from "../core/errors.ts";
import { shipped } from "../core/paths.ts";
import { describe, type Launch, type Surface } from "../core/surface.ts";

const helper = shipped("helpers/windows.ps1");
/** The helper only sends a sentence. These say what an agent can do about it. */
const known: [RegExp, Code, string][] = [
  [
    /already open/,
    "not_allowed",
    "Ask the person to close their window. Never close it yourself.",
  ],
  [/found 0/, "not_found", "Copy the role, name and id from the view."],
  [
    /Expected one match|matches$/,
    "ambiguous",
    "Add the id from the view, or nth from 1.",
  ],
  [
    /disabled|off screen|no supported action/,
    "not_supported",
    "Check what the screen needs first, or pick another control.",
  ],
  [/window is gone/, "app_gone", "Call tea_finish, then tea_start again."],
];
function translate(message: string) {
  const [, code, next] = known.find(([test]) => test.test(message)) ?? [];
  return code ? new TeaError(code, message, next) : Error(message);
}
type Control = {
  name: string;
  role: string;
  id: string;
  enabled: boolean;
  on: boolean;
  value: string | null;
};
/** A PowerShell process that stays up, so each step costs milliseconds and not a new shell. */
function start() {
  if (process.platform !== "win32")
    throw new TeaError("not_supported", "Windows apps need a Windows computer");
  const child = spawn(
    "powershell.exe",
    [
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      "& ([scriptblock]::Create([IO.File]::ReadAllText($env:TEA_HELPER)))",
    ],
    { windowsHide: true, env: { ...process.env, TEA_HELPER: helper } },
  );
  let failure = "";
  child.on("error", (e) => (failure = e.message));
  child.stdin.on("error", () => {});
  child.stderr.on("data", (d) => (failure = (failure + d).slice(-500)));
  const lines = createInterface({ input: child.stdout })[
    Symbol.asyncIterator
  ]();
  let tail: Promise<unknown> = Promise.resolve();
  function call(op: string, input: object = {}): Promise<any> {
    const next = tail.then(async () => {
      child.stdin.write(
        Buffer.from(JSON.stringify({ ...input, op })).toString("base64") + "\n",
      );
      const timer = setTimeout(() => {
        failure = "Windows helper timed out on " + op;
        child.kill();
      }, 30000);
      try {
        const { value } = await lines.next();
        if (!value) throw Error(failure || "Windows helper stopped");
        const reply = JSON.parse(Buffer.from(value, "base64").toString("utf8"));
        if (reply.error) throw translate(reply.error);
        return reply;
      } finally {
        clearTimeout(timer);
      }
    });
    tail = next.catch(() => {});
    return next;
  }
  return { call, stop: () => child.kill() };
}
function windowsApp(name: string): WindowsApp {
  const app = named("apps", name);
  if (app.platform === "windows") return app;
  throw new TeaError(
    "invalid_input",
    name + " is an app for " + app.platform,
    "Set target to " + app.platform + ".",
  );
}
/** Opens a named app, or attaches to the window set in TEA_WINDOWS_PID and leaves it open. */
export async function openWindows({ app: name }: Launch): Promise<Surface> {
  const app = name ? windowsApp(name) : undefined;
  const input = !!app || process.env.TEA_WINDOWS_INPUT === "1";
  const host = start();
  let scope: { pid: number; hwnd: number; only?: number[] };
  try {
    if (app) scope = await host.call("open", app);
    else {
      const pid = z.coerce
        .number()
        .int()
        .positive()
        .safeParse(process.env.TEA_WINDOWS_PID).data;
      if (!pid)
        throw new TeaError(
          "not_configured",
          "Which Windows app?",
          "Name it under apps in tea.json and pass that name as app.",
        );
      const child = Number(process.env.TEA_WINDOWS_CHILD_PID) || undefined;
      const only = child ? [pid, child] : [pid];
      const { hwnd } = await host.call("attach", {
        pid,
        hwnd: process.env.TEA_WINDOWS_HWND,
        only,
      });
      scope = { pid, hwnd, only };
    }
  } catch (e) {
    host.stop();
    throw e;
  }
  const frame = async (h = host) =>
    Buffer.from((await h.call("frame")).image, "base64");
  return {
    info: "Windows · PID " + scope.pid,
    limits: ["Controls were used through UI Automation, not the real mouse"],
    settleMs: 4000,
    restarts: !!app,
    async view() {
      const items: Control[] = (await host.call("tree")).items;
      return items
        .filter((i) => i.name || i.value)
        .map((i) => describe(i))
        .join("\n");
    },
    async act(s) {
      if (!input)
        throw new TeaError(
          "not_allowed",
          "This window was attached for reading only",
          "Ask the owner to set TEA_WINDOWS_INPUT=1.",
        );
      if (s.op === "press")
        throw new TeaError(
          "not_supported",
          "Key presses are not available for Windows apps",
          "Use click or fill on a control.",
        );
      await host.call(s.op, s);
    },
    read: async (s) => {
      const r = await host.call("read", s);
      return { count: r.count, value: r.value ?? undefined };
    },
    shot: () => frame(),
    // Recording gets its own helper, so a slow step never holds up the picture.
    async camera() {
      const second = start();
      await second.call("attach", {
        pid: scope.pid,
        hwnd: scope.hwnd,
        only: scope.only,
      });
      return { grab: () => frame(second), stop: second.stop };
    },
    async close() {
      try {
        if (app) await host.call("close");
      } finally {
        host.stop();
      }
    },
  };
}
