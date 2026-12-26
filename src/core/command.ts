import { extname } from "node:path";
import { fileURLToPath } from "node:url";
import { version } from "./version.ts";

/** This installation's own entry point, whether run from source or from the build. */
export const entry = fileURLToPath(
  new URL("../cli" + extname(import.meta.url), import.meta.url),
);
/** npx keeps its copy in a cache that can be cleared, so settings must never point there. */
const viaNpx = (path: string) => /[\\/]_npx[\\/]/.test(path);
const spec = "tea-agents@" + version;

/** A shell command for this very copy. The quickest, but only safe to use today. */
export const direct = (path = entry) => `node "${path.replaceAll("\\", "/")}"`;
/** A shell command that still works next month. */
export const command = (path = entry) =>
  viaNpx(path) ? "npx -y " + spec : direct(path);
/** How an MCP client starts TEA. */
export function server(path = entry, platform = process.platform) {
  if (!viaNpx(path)) return { command: process.execPath, args: [path, "mcp"] };
  const args = ["-y", spec, "mcp"];
  // On Windows npx is a script, which a client can't start by itself.
  return platform === "win32"
    ? { command: "cmd", args: ["/d", "/c", "npx", ...args] }
    : { command: "npx", args };
}
/** Texts say `tea setup`. Turn that into something that works on this computer. */
export const spell = (text: string) =>
  text.replace(
    /\btea (?=(setup|doctor|config|list|close)\b)/g,
    () => command() + " ",
  );
