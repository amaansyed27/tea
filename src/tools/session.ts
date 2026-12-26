import { readFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { z } from "zod";
import { explain, type Problem } from "../core/errors.ts";
import type { Options, Session } from "../core/session.ts";
import { step, type Step } from "../core/step.ts";
import { tool } from "../core/tool.ts";
import { target, type Target } from "../surfaces/index.ts";
import { discover } from "./discover.ts";

type Desk = {
  session: () => Session;
  active: () => Session | undefined;
  open: (
    t: Target | undefined,
    o: Options,
    record: boolean,
  ) => Promise<Session>;
  finish: (reason: string, html?: boolean) => Promise<unknown>;
};
/** The loop every test follows: open, look, act, check, finish. */
export function sessionTools({ session, active, open, finish }: Desk) {
  async function picture() {
    const path = await session().snapshot();
    return { path, image: readFileSync(path, "base64") };
  }
  async function run(steps: Step[], image: boolean) {
    const s = session();
    const before = s.entries.length;
    const starts: number[] = [];
    const results: string[] = [];
    let error: Problem | undefined;
    for (const action of steps) {
      starts.push(s.entries.length);
      try {
        results.push(await s.run(action));
      } catch (e) {
        results.push("missed");
        error = explain(e);
        s.miss(error.message);
      }
      if (["fail", "missed"].includes(results.at(-1)!)) break;
    }
    // Let the screen react before describing it.
    await delay(250);
    const appErrors = starts.flatMap((from, i) =>
      s
        .appErrors(from, starts[i + 1])
        .map((e) => (steps.length > 1 ? `during step ${i + 1}, ` : "") + e),
    );
    const notRun = steps.length - results.length;
    const failed = s.entries.slice(before).find((e) => e.event === "fail");
    return {
      results,
      ...(notRun && { notRun }),
      ...(failed && { reason: failed.detail }),
      ...(error && { error }),
      // A blind tester sees the screen only. The final result lists these.
      ...(appErrors.length && !s.goals.length && { appErrors }),
      // An agent that used a wrong name needs all of them, not only the new ones.
      ...(error?.code === "not_found"
        ? { view: await s.observe() }
        : await s.react()),
      ...(image && (await picture())),
    };
  }
  return [
    tool(
      "discover",
      "Show which targets can be opened now, what the others need, and every name in tea.json. Start here if you don't know the target.",
      {},
      async () => {
        const s = active();
        return {
          ...(await discover()),
          ...(s && { open: s.options.app ?? s.target }),
        };
      },
      { reads: true },
    ),
    tool(
      "start",
      "Open one app for testing and return its controls. For a web app give url. For a Windows or Android app give its name from tea.json as app. Set record to true when a person will want to watch. Windows apps open on the real screen and can catch what the person is typing, so ask before you start one. Use synthetic data only.",
      {
        target: target
          .optional()
          .describe(
            "Not needed with url or app. fixed and broken are TEA's own practice pages.",
          ),
        url: z
          .string()
          .optional()
          .describe(
            "Local address of a web app, such as http://localhost:3000",
          ),
        app: z.string().optional().describe("App name in tea.json"),
        record: z
          .boolean()
          .default(false)
          .describe("Save an MP4 of the run with each step captioned"),
        emulation: z
          .string()
          .optional()
          .describe('Phone or tablet from tea_profiles, such as "Pixel 7"'),
        headed: z
          .boolean()
          .default(false)
          .describe("Show the window on the person's screen. Ask first."),
      },
      async ({ target, record, ...options }) => {
        const s = await open(target, options, record);
        return { view: await s.observe() };
      },
    ),
    tool(
      "observe",
      "Read every control on the screen, optionally with a picture. Use offset to continue a long view.",
      {
        image: z.boolean().default(false),
        offset: z.number().int().nonnegative().default(0),
      },
      async ({ image, offset }) => ({
        view: await session().observe(offset),
        ...(image && (await picture())),
      }),
      { reads: true },
    ),
    tool(
      "act",
      "Do one step or one check, using the exact role and name from the view. Returns what changed on screen. A missed step changed nothing, so correct it and try again.",
      { action: step, image: z.boolean().default(false) },
      async ({ action, image }) => {
        const { results, ...rest } = await run([action], image);
        return { status: results[0], ...rest };
      },
    ),
    tool(
      "run",
      "Do up to 12 known steps in one call. Stops at the first failed check or missed step, and says how many were not run.",
      {
        steps: z.array(step).min(1).max(12),
        image: z.boolean().default(false),
      },
      ({ steps, image }) => run(steps, image),
    ),
    tool(
      "mark",
      "Add a short note to the timeline and the recording.",
      { note: z.string().max(1000) },
      ({ note }) => {
        session().log("note", note);
        return { saved: true };
      },
    ),
    tool(
      "finish",
      "Close the app and return the verdict, failures, findings, limits, video and evidence paths. Always call this. Set html to true for a timeline a person can read.",
      { html: z.boolean().default(false) },
      ({ html }) => finish("complete", html),
    ),
  ];
}
