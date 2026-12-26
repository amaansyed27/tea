import { existsSync } from "node:fs";
import { join } from "node:path";
import { configPath, settings } from "../core/config.ts";
import { hasFfmpeg } from "../core/recording.ts";
import { findBrowser } from "../surfaces/browser.ts";
import type { Target } from "../surfaces/index.ts";

const exists = (path?: string) => !!path && existsSync(path);
/** What can be opened right now, and what each other target still needs. */
export async function discover() {
  const { apps, commands, requests, files, devices } = settings();
  const has = (platform: string) =>
    Object.values(apps).some((a) => a.platform === platform);
  const browser = findBrowser();
  const need = "Run tea setup --browser, or install Chrome or Edge";
  const checks: [Target, unknown, string][] = [
    ["web", browser, need],
    ["fixed", browser, need],
    ["broken", browser, need],
    [
      "windows",
      process.platform === "win32" &&
        (has("windows") || process.env.TEA_WINDOWS_PID),
      "Name a Windows app under apps in tea.json",
    ],
    ["android", has("android"), "Name an Android app under apps in tea.json"],
    [
      "electron",
      exists(process.env.TEA_ELECTRON_EXE),
      "Set TEA_ELECTRON_EXE to a test build",
    ],
    [
      "extension",
      process.env.TEA_EXTENSION &&
        exists(join(process.env.TEA_EXTENSION, "manifest.json")),
      "Set TEA_EXTENSION to an unpacked extension",
    ],
  ];
  const config = configPath();
  const names = {
    apps: Object.fromEntries(
      Object.entries(apps).map(([name, a]) => [name, a.platform]),
    ),
    commands: Object.keys(commands),
    requests: Object.keys(requests),
    files: Object.keys(files),
    devices: Object.keys(devices),
  };
  return {
    targets: checks.filter(([, ok]) => ok).map(([name]) => name),
    missing: Object.fromEntries(
      checks.filter(([, ok]) => !ok).map(([name, , how]) => [name, how]),
    ),
    ...Object.fromEntries(
      Object.entries(names).filter(([, v]) => Object.keys(v).length),
    ),
    config: config.path + (config.found ? "" : " (not created yet)"),
    ...(browser && { browser: browser.channel ?? browser.name }),
    recording: await hasFfmpeg(),
  };
}
