import { existsSync } from "node:fs";
import { lasting } from "../core/paths.ts";

/** Browsers that `tea setup` downloaded for TEA. */
export const browsers = lasting("browsers");
if (existsSync(browsers)) process.env.PLAYWRIGHT_BROWSERS_PATH ??= browsers;
