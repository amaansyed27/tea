import { readFileSync } from "node:fs";
import { z } from "zod";
import { TeaError } from "../core/errors.ts";
import { inputSchema } from "../core/tool.ts";
import { createToolkit } from "../tools/index.ts";
import type { Command } from "./args.ts";
import { show, showError } from "./output.ts";

export const list: Command = ({ args }) => {
  for (const t of createToolkit("cli").find(args.join(" ")))
    console.log(t.name.padEnd(22), t.description);
};
export const describe: Command = ({ args }) => {
  const t = createToolkit("cli").describe(args[0] ?? "");
  const { name, description } = t;
  console.log(
    JSON.stringify({ name, description, input: inputSchema(t) }, null, 2),
  );
};
/** One tool that needs no open app. */
export async function callOnce(tool: string, input: unknown) {
  const kit = createToolkit("cli");
  try {
    show(tool, await kit.call(tool, input));
  } finally {
    await kit.close();
  }
}
/** After a failure, only keep evidence and clean up. */
const AFTER_FAILURE = [
  "tea_finish",
  "tea_device_finish",
  "tea_observe",
  "tea_mark",
  "tea_finding",
  "tea_record_stop",
  "tea_diagnostics",
];
const calls = z
  .array(z.object({ tool: z.string(), input: z.unknown().optional() }))
  .min(1)
  .max(100);
export const flow: Command = async ({ args: [path] }) => {
  if (!path)
    throw new TeaError(
      "invalid_input",
      "Which flow file?",
      "Try tea flow examples/flow.json.",
    );
  const steps = calls.parse(JSON.parse(readFileSync(path, "utf8")));
  const kit = createToolkit("cli");
  try {
    for (const c of steps) {
      if (process.exitCode && !AFTER_FAILURE.includes(c.tool)) continue;
      try {
        show(c.tool, await kit.call(c.tool, c.input));
      } catch (e) {
        showError(e, c.tool);
      }
    }
  } finally {
    // A flow that broke still hands over its evidence.
    const left = await kit.close();
    if (left) show("tea_finish", left);
  }
};
