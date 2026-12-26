import { z } from "zod";
import { spell } from "./command.ts";

export type Code =
  | "invalid_input"
  | "unknown_tool"
  | "no_session"
  | "session_open"
  | "not_configured"
  | "not_installed"
  | "not_supported"
  | "not_allowed"
  | "not_found"
  | "ambiguous"
  | "app_gone"
  | "failed";

/** An error an agent can act on: what went wrong, and what to do next. */
export class TeaError extends Error {
  code: Code;
  next?: string;
  constructor(code: Code, message: string, next?: string) {
    super(message);
    this.name = "TeaError";
    this.code = code;
    this.next = next;
  }
}
export type Problem = { code: Code; message: string; next: string };

const advice: Partial<Record<Code, string>> = {
  no_session:
    'Open an app with tea_start, for example {"url":"http://localhost:3000"}.',
  session_open: "Call tea_finish to close the open app first.",
  app_gone: "Call tea_finish to keep the evidence, then tea_start again.",
  not_found: "Call tea_observe and copy the role and name exactly.",
};
const gone =
  /has been closed|Target closed|Browser closed|window is gone|crashed/i;

export const firstLine = (e: unknown, limit = 300) =>
  (e instanceof Error ? e.message : String(e)).split("\n")[0].slice(0, limit);

/** Turn anything thrown into the one error shape that MCP and the CLI both return. */
export function explain(e: unknown, tool = ""): Problem {
  const problem = sort(e, tool);
  return { ...problem, next: spell(problem.next) };
}
function sort(e: unknown, tool: string): Problem {
  if (e instanceof TeaError)
    return {
      code: e.code,
      message: e.message,
      next: e.next ?? advice[e.code] ?? "Fix this before trying again.",
    };
  if (e instanceof z.ZodError)
    return {
      code: "invalid_input",
      message: e.issues
        .slice(0, 4)
        .map((i) => (i.path.length ? i.path.join(".") + ": " : "") + i.message)
        .join("; "),
      next: `Correct these fields. The schema is in tea_search {"query":"${tool.replace("tea_", "")}","schemas":true}.`,
    };
  const message = firstLine(e);
  const code = gone.test(message) ? "app_gone" : "failed";
  return {
    code,
    message,
    next:
      advice[code] ??
      "Do not repeat the same call. Check the screen with tea_observe, and run tea doctor if TEA itself seems broken.",
  };
}
