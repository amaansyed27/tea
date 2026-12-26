// Playwright decides where its browsers live as it loads, so this has to run first.
import "./playwright-home.ts";
export {
  chromium,
  devices,
  firefox,
  webkit,
  _electron as electron,
} from "playwright";
export type { Browser, Locator, Page } from "playwright";
