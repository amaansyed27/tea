import {
  cpSync,
  existsSync,
  mkdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";
import { TeaError } from "../core/errors.ts";
import { clients, read, type Client } from "./clients.ts";
import { skillFiles, skillState } from "./skill.ts";

type Change = { client: string; what: "mcp" | "skill"; path: string } & (
  | { state: "add" | "update"; apply: (backup: string) => void }
  | { state: "current" }
  | { state: "manual"; why: string; paste: string }
);
/** Replace a file in one move, so a client never reads half of it. */
function replace(path: string, text: string) {
  mkdirSync(dirname(path), { recursive: true });
  const draft = path + ".tea-" + process.pid;
  writeFileSync(draft, text, { mode: 0o600 });
  renameSync(draft, path);
}
function mcpChange(c: Client): Change {
  const before = read(c.config);
  const edit = c.edit(before);
  const base = { client: c.name, what: "mcp" as const, path: c.config };
  if (edit.state === "current") return { ...base, state: "current" };
  if (edit.state === "manual") return { ...base, ...edit, paste: c.show() };
  return {
    ...base,
    state: edit.state,
    apply(backup) {
      // A running client may have saved the file since the plan was made.
      const now = read(c.config);
      const fresh = c.edit(now);
      if (!("text" in fresh)) return;
      if (now) {
        mkdirSync(backup, { recursive: true });
        writeFileSync(join(backup, c.name + "-" + basename(c.config)), now, {
          mode: 0o600,
        });
      }
      replace(c.config, fresh.text);
    },
  };
}
function skillChange(c: Client): Change {
  const dir = join(c.skills, "tea");
  const state = skillState(c.skills);
  const base = { client: c.name, what: "skill" as const, path: dir };
  if (state === "current") return { ...base, state };
  return {
    ...base,
    state,
    apply(backup) {
      if (existsSync(dir)) {
        cpSync(dir, join(backup, c.name + "-skill"), { recursive: true });
        rmSync(dir, { recursive: true });
      }
      for (const f of skillFiles()) replace(join(dir, f.path), f.text);
    },
  };
}
/** Decide everything first. Nothing is written until the plan is applied. */
export function plan(names: string[] | undefined, home = homedir()) {
  const all = clients(home);
  const unknown = names?.find((n) => !all.some((c) => c.name === n));
  if (unknown)
    throw new TeaError(
      "invalid_input",
      "TEA has no automatic setup for " + unknown,
      `Use one of ${all.map((c) => c.name).join(", ")}, or paste the output of tea config into ${unknown}'s MCP settings.`,
    );
  const chosen = all.filter((c) => (names ? names.includes(c.name) : c.found));
  if (!chosen.length)
    throw new TeaError(
      "not_found",
      "No supported client was found",
      "Name one with --client, or paste the output of tea config into your client's MCP settings.",
    );
  const seen = new Set<string>();
  return chosen
    .flatMap((c) => [mcpChange(c), skillChange(c)])
    .filter((c) => !seen.has(c.path) && seen.add(c.path));
}
export function apply(changes: Change[], home = homedir()) {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const backup = join(home, ".tea", "backups", stamp);
  for (const c of changes) if ("apply" in c) c.apply(backup);
  return existsSync(backup) ? backup : undefined;
}
export const summary = (changes: Change[]) =>
  changes.map(({ client, what, path, state, ...rest }) => ({
    client,
    what,
    state,
    path,
    ...("why" in rest && { why: rest.why, paste: rest.paste }),
  }));
