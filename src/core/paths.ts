import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** A file that ships with TEA. Source and build keep the same folder depth. */
export const shipped = (path: string) =>
  fileURLToPath(new URL("../../" + path, import.meta.url));

/** Files in an installed package vanish with the next update, so keep downloads out of it. */
export const lasting = (path: string) =>
  /[\\/]node_modules[\\/]/.test(shipped(""))
    ? join(homedir(), ".tea", path)
    : shipped(".tea/" + path);

function prepare(dir: string) {
  mkdirSync(dir, { recursive: true });
  return dir;
}
/** The project's own .tea folder, which keeps itself out of version control. */
export function workspace(...parts: string[]) {
  let root = resolve(".tea");
  try {
    prepare(root);
  } catch {
    // A desktop client can start TEA in a folder nobody may write to.
    root = prepare(join(homedir(), ".tea"));
  }
  try {
    writeFileSync(join(root, ".gitignore"), "*\n", { flag: "wx" });
  } catch {
    // Already there.
  }
  return prepare(join(root, ...parts));
}
export const runsFolder = () =>
  process.env.TEA_RUNS
    ? prepare(resolve(process.env.TEA_RUNS))
    : workspace("runs");
