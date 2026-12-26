import { existsSync } from "node:fs";
import { z } from "zod";
import { webURL } from "../core/config.ts";
import { TeaError } from "../core/errors.ts";
import { shipped } from "../core/paths.ts";
import type { Launch } from "../core/surface.ts";
import { listen, pageSurface } from "./page.ts";
import { chromium, devices, firefox, webkit } from "./playwright.ts";

export const engines = { chromium, firefox, webkit };
export const engineName = () =>
  z
    .enum(["chromium", "firefox", "webkit"], {
      error: "TEA_ENGINE must be chromium, firefox or webkit",
    })
    .parse(process.env.TEA_ENGINE || "chromium");

const places = {
  win32: (path: string) =>
    ["PROGRAMFILES", "PROGRAMFILES(X86)", "LOCALAPPDATA"].map(
      (k) => process.env[k] + "\\" + path,
    ),
};
/** Where Chrome and Edge install themselves. Most computers need no download. */
const installed: Record<string, string[]> = {
  chrome: [
    ...places.win32("Google\\Chrome\\Application\\chrome.exe"),
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/opt/google/chrome/chrome",
  ],
  msedge: [
    ...places.win32("Microsoft\\Edge\\Application\\msedge.exe"),
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
    "/opt/microsoft/msedge/msedge",
  ],
};
/** Which browser a run will use, or undefined when there is none. */
export function findBrowser() {
  const name = engineName();
  const downloaded = existsSync(engines[name].executablePath());
  if (name !== "chromium") return downloaded ? { name } : undefined;
  if (process.env.TEA_CHANNEL)
    return { name, channel: process.env.TEA_CHANNEL };
  // "chromium" selects the downloaded build's normal mode, not the cut-down shell.
  if (downloaded) return { name, channel: "chromium" };
  const channel = Object.keys(installed).find((c) =>
    installed[c].some((path) => existsSync(path)),
  );
  return channel ? { name, channel } : undefined;
}
export async function openBrowser(launch: Launch & { fixture?: string }) {
  const url = launch.fixture
    ? new URL("http://tea.invalid/?" + launch.fixture)
    : webURL(launch.url);
  const found = findBrowser();
  if (!found)
    throw new TeaError(
      "not_installed",
      "No browser found for " + engineName(),
      "Run tea setup --browser, or install Chrome or Edge.",
    );
  const preset = launch.emulation ? devices[launch.emulation] : undefined;
  if (preset?.isMobile && found.name === "firefox")
    throw new TeaError(
      "not_supported",
      "Firefox can't emulate a phone",
      "Set TEA_ENGINE to chromium or webkit.",
    );
  const browser = await engines[found.name].launch({
    headless: !launch.headed,
    channel: found.channel,
  });
  const close = () => browser.close();
  try {
    const context = await browser.newContext({
      ...preset,
      serviceWorkers: "block",
      acceptDownloads: false,
    });
    const outside = new Set<string>();
    await context.route("**/*", (route) => {
      const u = new URL(route.request().url());
      if (u.origin !== url.origin) {
        if (!outside.has(u.origin)) launch.log("blocked request", u.origin);
        outside.add(u.origin);
        return route.abort();
      }
      if (!launch.fixture) return route.continue();
      return u.pathname === "/"
        ? route.fulfill({
            path: shipped("fixtures/draft.html"),
            contentType: "text/html",
          })
        : route.abort();
    });
    await context.routeWebSocket("**/*", (ws) => {
      if (!launch.fixture && new URL(ws.url()).host === url.host)
        ws.connectToServer();
      else ws.close();
    });
    const page = await context.newPage();
    if (!launch.manual) listen(page, launch.log);
    try {
      await page.goto(url.href, {
        waitUntil: "domcontentloaded",
        timeout: 15000,
      });
    } catch (e) {
      if (
        !/ERR_CONNECTION_REFUSED|NS_ERROR_CONNECTION_REFUSED|Could not connect/i.test(
          String(e),
        )
      )
        throw e;
      throw new TeaError(
        "not_found",
        "Nothing is running at " + url.origin,
        "Start the app's development server, wait until it is ready, then call tea_start again.",
      );
    }
    const label = (found.channel ?? found.name) + " " + browser.version();
    return pageSurface(page, {
      info: label + " · " + url.origin,
      limits: [
        label +
          " on " +
          process.platform +
          (launch.headed ? "" : ", no visible window"),
        ...(launch.emulation
          ? [launch.emulation + " is emulated, not a real device"]
          : []),
      ],
      close,
    });
  } catch (e) {
    await close();
    throw e;
  }
}
