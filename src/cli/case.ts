import { readFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { createInterface } from "node:readline/promises";
import { setTimeout as delay } from "node:timers/promises";
import { z } from "zod";
import { TeaError, explain } from "../core/errors.ts";
import { Session, type Result } from "../core/session.ts";
import { MAX_STEPS, step, type Step } from "../core/step.ts";
import { target } from "../surfaces/index.ts";
import type { Command, Input } from "./args.ts";
import { print } from "./output.ts";

const note = {
  role: "textbox",
  name: "Field notes",
  value: "Kochi · 14C",
} as const;
const draft: Step[] = [
  { op: "fill", ...note },
  { op: "click", role: "button", name: "Save draft" },
  { op: "reload" },
  { op: "value", ...note },
];
const saved = z.object({
  target,
  url: z.string().optional(),
  emulation: z.string().optional(),
  app: z.string().optional(),
  steps: z.array(step).min(1).max(MAX_STEPS),
});
/** Open, do something, and always hand back a result, even after Ctrl+C. */
async function hold(
  s: Session,
  flags: Input["flags"],
  work: (stopped: () => boolean) => Promise<boolean | void>,
) {
  let interrupted = false;
  let discard = false;
  const cancel = () => {
    interrupted = true;
    s.blocked = true;
    void s.stop().catch(() => {});
  };
  process.once("SIGINT", cancel);
  let result: Result | undefined;
  try {
    await s.open();
    if (flags.record) await s.record();
    discard = (await work(() => interrupted)) === true;
  } catch (e) {
    if (!interrupted) {
      s.block(e);
      console.error(JSON.stringify({ error: explain(e) }));
    }
  } finally {
    result = await s.finish(
      interrupted ? "interrupted" : "complete",
      flags.html && !discard,
    );
    process.off("SIGINT", cancel);
  }
  if (discard && !result?.cleanupError) {
    await rm(s.dir, { recursive: true, force: true });
    print({ discarded: true });
    return;
  }
  print(result);
  if (result?.verdict === "fail") process.exitCode = 1;
  if (
    result?.cleanupError ||
    s.blocked ||
    (!s.manual && result?.verdict !== "pass" && result?.verdict !== "fail")
  )
    process.exitCode = 2;
}
async function play(s: Session, steps: Step[], flags: Input["flags"]) {
  await hold(s, flags, async (stopped) => {
    if (flags.screenshots) await s.snapshot();
    for (const action of steps) {
      if (stopped()) break;
      const status = await s.run(action);
      if (flags.screenshots) await s.snapshot();
      if (status === "fail") break;
      // Give settings that save in the background a moment.
      if (action.op === "visible") await delay(450);
    }
  });
}
export const demo: Command = ({ flags }) => {
  const t = z.enum(["fixed", "broken"]).parse(flags.variant ?? "fixed");
  const { headed, emulation } = flags;
  return play(new Session(t, { headed, emulation }), draft, flags);
};
export const run: Command = ({ args: [path], flags }) => {
  if (!path)
    throw new TeaError(
      "invalid_input",
      "Which case file?",
      "Try tea run examples/draft.json.",
    );
  const { steps, target, ...rest } = saved.parse(
    JSON.parse(readFileSync(path, "utf8")),
  );
  const s = new Session(target, {
    headed: flags.headed,
    url: flags.url ?? rest.url,
    app: flags.app ?? rest.app,
    emulation: flags.emulation ?? rest.emulation,
  });
  return play(s, steps, flags);
};
/** Watch a person without touching anything. They stay in control. */
export const manual: Command = ({ flags }) => {
  const s = new Session(target.parse(flags.target ?? "web"), {
    manual: true,
    url: flags.url,
    app: flags.app,
  });
  return hold(s, flags, async () => {
    const rl = createInterface({
      input: process.stdin,
      output: process.stdout,
    });
    rl.on("SIGINT", () => {
      process.emit("SIGINT");
      rl.close();
    });
    console.log(
      "Passive mode. Enter notes or use /shot /pause /resume /done /discard.",
    );
    let paused = false;
    try {
      for await (const line of rl) {
        if (line === "/done") return false;
        if (line === "/discard") {
          if (s.recording) await s.stopRecording(true);
          return true;
        }
        if (line === "/pause" || line === "/resume") {
          paused = line === "/pause";
          await s.recording?.pause(paused);
          console.log(paused ? "Paused" : "Resumed");
        } else if (paused) continue;
        else if (line === "/shot") console.log(await s.snapshot());
        else if (line.trim()) s.log("note", line.slice(0, 1000));
      }
    } finally {
      rl.close();
    }
  });
};
