import { z } from "zod";
import { named } from "../core/config.ts";
import { TeaError, explain } from "../core/errors.ts";
import { Session, type Options } from "../core/session.ts";
import { inputSchema, tool, type Tool } from "../core/tool.ts";
import type { Target } from "../surfaces/index.ts";
import { blindTools, testerTools } from "./blind.ts";
import { deviceTools } from "./device.ts";
import { matrixTools } from "./matrix.ts";
import { pageTools } from "./page.ts";
import { projectTools } from "./project.ts";
import { recordingTools } from "./recording.ts";
import { sessionTools } from "./session.ts";

const outcome = z.object({ pass: z.boolean() });
const subject = (args: Record<string, unknown>) => {
  const what = args.text ?? args.name ?? args.label ?? args.before;
  return typeof what === "string" ? " · " + what : "";
};
/** One registry with at most one open app. The CLI, MCP server and API all use it. */
export function createToolkit(via: "cli" | "mcp" = "mcp") {
  let active: Session | undefined;
  const device = deviceTools();
  const session = () => {
    if (!active) throw new TeaError("no_session", "No app is open");
    return active;
  };
  async function finish(reason: string, html = false) {
    const s = session();
    try {
      return await s.finish(reason, html);
    } finally {
      active = undefined;
    }
  }
  async function open(
    t: Target | undefined,
    options: Options,
    record: boolean,
  ) {
    if (active)
      throw new TeaError(
        "session_open",
        (active.options.app ?? active.target) + " is already open",
      );
    // Naming the app is enough. It already says which platform it is for.
    t ??= options.app ? named("apps", options.app).platform : "web";
    const s = (active = new Session(t, options));
    try {
      await s.open();
      if (record) await s.record();
      return s;
    } catch (e) {
      s.block(e);
      await finish("launch failed");
      throw e;
    }
  }
  const tools: Tool[] = [
    ...sessionTools({ session, active: () => active, open, finish }),
    ...recordingTools(session),
    ...blindTools(session, open, via),
    ...pageTools(session),
    ...matrixTools,
    ...projectTools,
    ...device.tools,
  ];
  tools.push(
    tool(
      "search",
      "Find a tool by keyword, optionally with its JSON schema.",
      { query: z.string().default(""), schemas: z.boolean().default(false) },
      ({ query, schemas }) =>
        find(query).map((t) => ({
          name: t.name,
          description: t.description,
          ...(schemas && { input: inputSchema(t) }),
        })),
      { reads: true },
    ),
  );
  const byName = new Map(tools.map((t) => [t.name, t]));
  const find = (query = "") => {
    const words = query.toLowerCase().split(/\s+/);
    return tools.filter((t) => {
      const text = (t.name + " " + t.description).toLowerCase();
      return words.every((w) => text.includes(w));
    });
  };
  function describe(name: string) {
    const t = byName.get(name) ?? byName.get("tea_" + name);
    if (t) return t;
    const near = tools
      .filter((t) =>
        name.split("_").some((w) => w.length > 3 && t.name.includes(w)),
      )
      .map((t) => t.name);
    throw new TeaError(
      "unknown_tool",
      "There is no tool called " + name,
      near.length
        ? "Did you mean " + near.slice(0, 4).join(", ") + "?"
        : "Find one with tea_search.",
    );
  }
  async function call(name: string, input: unknown = {}): Promise<any> {
    const t = describe(name);
    const args = t.schema.parse(input);
    const s = active;
    if (s?.goals.length && ![...testerTools, "tea_finish"].includes(t.name))
      throw new TeaError(
        "not_allowed",
        t.name + " is not available during a blind test",
        "Use only " + testerTools.join(", ") + ".",
      );
    const result = await t.run(args);
    // Any tool that reports pass or fail counts toward the open run.
    const { success, data } = outcome.safeParse(result);
    if (s && s === active && success)
      s.check(data.pass, t.name.slice(4).replaceAll("_", " ") + subject(args));
    return result;
  }
  async function close() {
    try {
      if (active) {
        // Closing is how a blind test ends, once the tester has reported every goal.
        const { goals } = active;
        const over = goals.length > 0 && goals.every((g) => g.outcome);
        active.blocked ||= !over;
        return await finish(over ? "complete" : "disconnected");
      }
    } finally {
      await device.close();
    }
  }
  return {
    tools,
    find,
    describe,
    call,
    close,
    /** False once nothing would be lost by stopping the process. */
    busy: () => !!active || device.open(),
  };
}
export type Toolkit = ReturnType<typeof createToolkit>;
export { explain };
