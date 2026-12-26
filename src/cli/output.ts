import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { explain } from "../core/errors.ts";
import { runsFolder } from "../core/paths.ts";

export const print = (value: unknown) => console.log(JSON.stringify(value));
/** 0 pass, 1 the app failed a check, 2 the test itself could not be done. */
function exitCode(result: any) {
  const said = [result?.verdict, result?.status, ...(result?.results ?? [])];
  if (result?.cleanupError || said.includes("missed")) return 2;
  if (result?.pass === false || said.includes("fail")) return 1;
  const unsure = said.includes("blocked") || said.includes("inconclusive");
  return unsure && !result.goals ? 2 : 0;
}
/** Print one result. Pictures become files, since base64 is no use in a terminal. */
export function show(tool: string, result: any) {
  if (typeof result?.image === "string" && result.image.length > 1000) {
    const { image, ...rest } = result;
    if (!rest.path) {
      rest.path = join(runsFolder(), "capture-" + Date.now() + ".png");
      writeFileSync(rest.path, Buffer.from(image, "base64"));
    }
    result = rest;
  }
  print({ tool, result });
  const code = exitCode(result);
  if (code) process.exitCode = code;
}
/** Errors go to stdout in the same JSON shape MCP uses, so agents read one format. */
export function showError(e: unknown, tool?: string) {
  print({ ...(tool && { tool }), error: explain(e, tool) });
  process.exitCode = 2;
}
