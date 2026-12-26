import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { TeaError, firstLine } from "../core/errors.ts";

const options = {
  target: { type: "string" },
  url: { type: "string" },
  app: { type: "string" },
  variant: { type: "string" },
  emulation: { type: "string" },
  goal: { type: "string", multiple: true },
  minutes: { type: "string" },
  client: { type: "string", multiple: true },
  dir: { type: "string" },
  browser: { type: "boolean" },
  "dry-run": { type: "boolean" },
  yes: { type: "boolean", short: "y" },
  headed: { type: "boolean" },
  html: { type: "boolean" },
  screenshots: { type: "boolean" },
  record: { type: "boolean" },
  help: { type: "boolean", short: "h" },
} as const;
export function parse() {
  try {
    const { positionals, values } = parseArgs({
      allowPositionals: true,
      options,
    });
    const [command = "", ...args] = positionals;
    return { command, args, flags: values };
  } catch (e) {
    throw new TeaError("invalid_input", firstLine(e), "Run tea --help.");
  }
}
export type Input = ReturnType<typeof parse>;
export type Command = (input: Input) => Promise<void> | void;

/** Tool arguments: JSON, or - to read them from stdin and avoid shell quoting. */
export function payload(text?: string): unknown {
  const raw = text === "-" ? readFileSync(0, "utf8") : text;
  try {
    return JSON.parse(raw?.trim() || "{}");
  } catch (e) {
    throw new TeaError(
      "invalid_input",
      "The arguments are not valid JSON: " + firstLine(e),
      "Quoting is the usual cause. Pass - and send the JSON on stdin.",
    );
  }
}
