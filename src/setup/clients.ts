import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { server } from "../core/command.ts";

type Spec = ReturnType<typeof server>;
export type Edit =
  | { state: "current" }
  | { state: "add" | "update"; text: string }
  | { state: "manual"; why: string };
export type Client = {
  name: string;
  /** Present on this computer. */
  found: boolean;
  config: string;
  skills: string;
  edit: (text: string) => Edit;
  show: () => string;
};
const same = (a: unknown, b: Spec) =>
  JSON.stringify([(a as Spec)?.command, (a as Spec)?.args]) ===
  JSON.stringify([b.command, b.args]);

function editJson(text: string): Edit {
  const spec = server();
  let data: any;
  try {
    data = JSON.parse(text.replace(/^\uFEFF/, "") || "{}");
  } catch {
    return { state: "manual", why: "it is not plain JSON" };
  }
  const servers = data?.mcpServers ?? {};
  if (
    typeof data !== "object" ||
    Array.isArray(data) ||
    typeof servers !== "object"
  )
    return { state: "manual", why: "its layout is unexpected" };
  if (same(servers.tea, spec)) return { state: "current" };
  // Spreading keeps anything the person added, such as env.
  data.mcpServers = { ...servers, tea: { ...servers.tea, ...spec } };
  return {
    state: servers.tea ? "update" : "add",
    text: JSON.stringify(data, null, 2) + "\n",
  };
}
const tomlLines = () => {
  const { command, args } = server();
  return [
    "command = " + JSON.stringify(command),
    "args = " + JSON.stringify(args),
  ];
};
const tomlBlock = () =>
  // A device or browser matrix can outlast the client's 60 second default.
  ["[mcp_servers.tea]", ...tomlLines(), "tool_timeout_sec = 300"].join("\n");
function editToml(text: string): Edit {
  const lines = text.split(/\r?\n/);
  const at = lines.findIndex((l) =>
    /^\s*\[\s*mcp_servers\s*\.\s*"?tea"?\s*\]/.test(l),
  );
  if (at < 0) {
    if (/^\s*mcp_servers\s*(=|\.)|^\s*\[\s*mcp_servers\s*\]/m.test(text))
      return { state: "manual", why: "it declares MCP servers another way" };
    const gap = text.trim() ? text.replace(/\s*$/, "\n\n") : "";
    return { state: "add", text: gap + tomlBlock() + "\n" };
  }
  const next = lines.findIndex((l, i) => i > at && /^\s*\[/.test(l));
  const end = next < 0 ? lines.length : next;
  const own = lines.slice(at + 1, end);
  const kept = own.filter((l) => !/^\s*(command|args)\s*=/.test(l));
  if (own.some((l) => /^\s*args\s*=\s*\[\s*$/.test(l)))
    return { state: "manual", why: "its tea entry spans several lines" };
  if (tomlLines().every((l) => own.includes(l))) return { state: "current" };
  lines.splice(at + 1, end - at - 1, ...tomlLines(), ...kept);
  return { state: "update", text: lines.join("\n") };
}
const showJson = () =>
  JSON.stringify({ mcpServers: { tea: server() } }, null, 2);

/** Clients whose locations were checked against their own documentation. */
export function clients(home = homedir()): Client[] {
  const { CLAUDE_CONFIG_DIR, CODEX_HOME } = process.env;
  const shared = join(home, ".agents", "skills");
  const claude = CLAUDE_CONFIG_DIR || join(home, ".claude");
  const codex = CODEX_HOME || join(home, ".codex");
  const json = { edit: editJson, show: showJson };
  return [
    {
      name: "claude",
      found: existsSync(claude),
      config: join(CLAUDE_CONFIG_DIR || home, ".claude.json"),
      skills: join(claude, "skills"),
      ...json,
    },
    {
      name: "codex",
      found: existsSync(codex),
      config: join(codex, "config.toml"),
      skills: shared,
      edit: editToml,
      show: tomlBlock,
    },
    {
      name: "cursor",
      found: existsSync(join(home, ".cursor")),
      config: join(home, ".cursor", "mcp.json"),
      skills: join(home, ".cursor", "skills"),
      ...json,
    },
    {
      name: "gemini",
      found: existsSync(join(home, ".gemini")),
      config: join(home, ".gemini", "settings.json"),
      skills: shared,
      ...json,
    },
  ];
}
export const read = (path: string) =>
  existsSync(path) ? readFileSync(path, "utf8") : "";
