import { configPath, settings } from "../core/config.ts";
import { explain } from "../core/errors.ts";
import { hasFfmpeg } from "../core/recording.ts";
import { version } from "../core/version.ts";
import { findBrowser } from "../surfaces/browser.ts";
import { discover } from "../tools/discover.ts";
import { clients, read } from "./clients.ts";
import { entry, spell } from "../core/command.ts";
import { skillState } from "./skill.ts";

/** Is TEA itself ready? Every problem comes with the command that fixes it. */
export async function doctor(names?: string[]) {
  const fixes: string[] = [];
  const optional: string[] = [];
  const browser = findBrowser();
  if (!browser) fixes.push("No browser: run tea setup --browser");
  if (!(await hasFfmpeg()))
    optional.push(
      "No FFmpeg, so runs can't be recorded: install it or set TEA_FFMPEG",
    );
  try {
    settings();
  } catch (e) {
    const { message, next } = explain(e);
    fixes.push(message + ". " + next);
  }
  const connected = clients()
    .filter((c) => (names ? names.includes(c.name) : c.found))
    .map((c) => {
      const mcp = c.edit(read(c.config)).state;
      const skill = skillState(c.skills);
      if (mcp !== "current" || skill !== "current")
        (names ? fixes : optional).push(
          `${c.name} is not set up: run tea setup --client ${c.name}`,
        );
      const say = (s: string) =>
        s === "current" ? "ready" : s === "update" ? "outdated" : "missing";
      return { client: c.name, mcp: say(mcp), skill: say(skill) };
    });
  return {
    ready: !fixes.length,
    ...(fixes.length && { fixes: fixes.map(spell) }),
    ...(optional.length && { optional: optional.map(spell) }),
    version,
    node: process.version,
    entry,
    clients: connected,
    ...(fixes.length ? { config: configPath().path } : await discover()),
  };
}
