import { z } from "zod";
import type { Launch, Surface } from "../core/surface.ts";
import { openAndroid } from "./android.ts";
import { openBrowser } from "./browser.ts";
import { openElectron } from "./electron.ts";
import { openExtension } from "./extension.ts";
import { openWindows } from "./windows.ts";

/** Add a platform by writing one adapter that returns a Surface and listing it here. */
const adapters = {
  web: openBrowser,
  electron: openElectron,
  extension: openExtension,
  windows: openWindows,
  android: openAndroid,
  fixed: (o) => openBrowser({ ...o, fixture: "fixed" }),
  broken: (o) => openBrowser({ ...o, fixture: "broken" }),
} satisfies Record<string, (options: Launch) => Promise<Surface>>;
export type Target = keyof typeof adapters;
export const target = z.enum(Object.keys(adapters) as [Target, ...Target[]]);
export const openSurface = (
  target: Target,
  options: Launch,
): Promise<Surface> => adapters[target](options);
