import { TeaError } from "../core/errors.ts";
import type { Launch } from "../core/surface.ts";
import { listen, pageSurface } from "./page.ts";
import { electron } from "./playwright.ts";

export async function openElectron({ profile, manual, log }: Launch) {
  const executablePath = process.env.TEA_ELECTRON_EXE;
  if (!executablePath)
    throw new TeaError(
      "not_configured",
      "No Electron app is set",
      "Ask the owner to set TEA_ELECTRON_EXE to a trusted test build.",
    );
  const app = await electron.launch({
    executablePath,
    args: ["--user-data-dir=" + profile],
    cwd: profile,
    timeout: 20000,
  });
  const page = await app.firstWindow({ timeout: 15000 }).catch(async (e) => {
    await app.close();
    throw e;
  });
  if (!manual) listen(page, log);
  return pageSurface(page, {
    info: "Electron · PID " + app.process().pid,
    close: () => app.close(),
  });
}
