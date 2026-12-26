import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { shipped } from "../core/paths.ts";
import { command } from "../core/command.ts";

export const source = shipped("skills/tea");
/** The skill as this computer should have it: `tea` becomes a command that works here. */
export function skillFiles() {
  return readdirSync(source, { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile())
    .map((f) => {
      const path = join(f.parentPath, f.name);
      const text = readFileSync(path, "utf8")
        .replace("`npx -y tea-agents`.", () => "`" + command() + "`.")
        .replace(/^tea /gm, () => command() + " ");
      return { path: relative(source, path), text };
    });
}
export function skillState(folder: string) {
  const dir = join(folder, "tea");
  if (!existsSync(dir)) return "add" as const;
  const current = skillFiles().every(({ path, text }) => {
    const mine = join(dir, path);
    return existsSync(mine) && readFileSync(mine, "utf8") === text;
  });
  return current ? ("current" as const) : ("update" as const);
}
