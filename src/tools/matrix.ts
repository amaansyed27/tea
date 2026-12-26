import { z } from "zod";
import { TeaError } from "../core/errors.ts";
import { Session } from "../core/session.ts";
import { MAX_STEPS, step } from "../core/step.ts";
import { tool } from "../core/tool.ts";
import { devices } from "../surfaces/playwright.ts";

export const matrixTools = [
  tool(
    "profiles",
    "Search emulated phones, tablets and desktops by name. Returns Playwright profiles, not connected hardware.",
    {
      query: z.string().default(""),
      offset: z.number().int().nonnegative().default(0),
    },
    ({ query, offset }) => {
      const names = Object.keys(devices).filter((n) =>
        n.toLowerCase().includes(query.toLowerCase()),
      );
      return {
        total: names.length,
        profiles: names.slice(offset, offset + 25).map((name) => ({
          name,
          viewport: devices[name].viewport,
          touch: devices[name].hasTouch,
          suggestedEngine: devices[name].defaultBrowserType,
        })),
      };
    },
    { reads: true },
  ),
  tool(
    "matrix",
    "Repeat the same steps in a fresh browser for each emulated phone, tablet or desktop. The steps need at least one check. Use a backend that can be reset.",
    {
      target: z.enum(["web", "fixed", "broken"]).default("web"),
      url: z.string().optional(),
      profiles: z.array(z.string().min(1)).min(1).max(8),
      steps: z.array(step).min(1).max(MAX_STEPS),
      repeats: z.number().int().min(1).max(3).default(1),
    },
    async ({ target, url, profiles, steps, repeats }) => {
      if (
        !steps.some((s) => ["visible", "gone", "value"].includes(s.op)) ||
        steps.some((s) => s.op === "restart")
      )
        throw new TeaError(
          "invalid_input",
          "These steps prove nothing",
          "Add a visible, gone or value check, and leave out restart.",
        );
      const runs = [];
      for (const profile of profiles)
        for (let trial = 1; trial <= repeats; trial++) {
          const s = new Session(target, { url, emulation: profile });
          try {
            await s.open();
            for (const action of steps)
              if ((await s.run(action)) === "fail") break;
          } catch (e) {
            s.block(e);
          }
          const result = await s.finish();
          if (!result) throw Error("Missing result");
          runs.push({ trial, ...result });
          if (result.cleanupError || result.verdict === "blocked")
            return { pass: false, verdict: "blocked", runs };
        }
      const pass = runs.every((r) => r.verdict === "pass");
      return { pass, verdict: pass ? "pass" : "fail", runs };
    },
  ),
];
