import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { engineName } from "../surfaces/browser.ts";
import { browsers } from "../surfaces/playwright-home.ts";
import { TeaError } from "../core/errors.ts";

/** Download the selected engine for TEA. Only needed without Chrome or Edge. */
export function installBrowser() {
  const cli = fileURLToPath(
    new URL("cli.js", import.meta.resolve("playwright/package.json")),
  );
  const engine = engineName();
  const result = spawnSync(
    process.execPath,
    [cli, "install", engine, ...(engine === "chromium" ? ["--no-shell"] : [])],
    {
      // Setup prints one JSON result, so progress goes to stderr.
      stdio: ["ignore", 2, 2],
      env: {
        ...process.env,
        PLAYWRIGHT_BROWSERS_PATH:
          process.env.PLAYWRIGHT_BROWSERS_PATH || browsers,
      },
    },
  );
  if (result.error || result.status)
    throw new TeaError(
      "failed",
      "The " + engine + " download failed",
      "Check the connection and run tea setup --browser again.",
    );
  return engine;
}
