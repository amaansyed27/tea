import { readFileSync } from "node:fs";
import { shipped } from "./paths.ts";

export const version: string = JSON.parse(
  readFileSync(shipped("package.json"), "utf8"),
).version;
