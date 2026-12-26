import { resolve } from "node:path";
import { TeaError } from "../core/errors.ts";
import type { Launch } from "../core/surface.ts";
import { listen, pageSurface } from "./page.ts";
import { chromium } from "./playwright.ts";

export async function openExtension({ profile, headed, manual, log }: Launch) {
  if (!process.env.TEA_EXTENSION)
    throw new TeaError(
      "not_configured",
      "No extension is set",
      "Ask the owner to set TEA_EXTENSION to an unpacked extension folder.",
    );
  const dir = resolve(process.env.TEA_EXTENSION);
  const context = await chromium.launchPersistentContext(profile, {
    headless: !headed,
    channel: "chromium",
    args: ["--disable-extensions-except=" + dir, "--load-extension=" + dir],
  });
  try {
    const worker =
      context.serviceWorkers()[0] ||
      (await context.waitForEvent("serviceworker", { timeout: 10000 }));
    const popup = await worker.evaluate(
      () =>
        (globalThis as any).chrome.runtime.getManifest().action?.default_popup,
    );
    if (!popup)
      throw new TeaError(
        "not_supported",
        "This extension has no popup",
        "TEA can open Manifest V3 extensions that have a popup.",
      );
    const { host } = new URL(worker.url());
    const url = new URL(popup, "chrome-extension://" + host + "/");
    if (url.protocol !== "chrome-extension:" || url.host !== host)
      throw new TeaError("not_allowed", "The popup is outside the extension");
    const page = await context.newPage();
    if (!manual) listen(page, log);
    await page.goto(url.href);
    return pageSurface(page, {
      info: "Extension · " + host,
      limits: ["The popup is opened as a tab, not from the toolbar"],
      close: () => context.close(),
    });
  } catch (e) {
    await context.close();
    throw e;
  }
}
