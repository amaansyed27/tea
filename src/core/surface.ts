import type { Page } from "playwright";
import type { Step } from "./step.ts";

export type Pick = { role?: string; name: string; id?: string; nth?: number };
export type Input = Extract<Step, { op: "click" | "fill" | "press" }>;
export type Point = { x: number; y: number };
export type Camera = { grab: () => Promise<Buffer>; stop: () => void };
/**
 * One open app. Every platform implements this and nothing else, so sessions,
 * recording, blind tests and tools never ask what kind of app they are driving.
 */
export type Surface = {
  /** Shown in the report, for example the browser version or process ID. */
  info: string;
  /** What this kind of run can't prove. Returned with the verdict. */
  limits: string[];
  /** How long a check may wait for the screen to catch up. */
  settleMs: number;
  /** Only for apps built on a browser. */
  page?: Page;
  view(): Promise<string>;
  act(input: Input, timeoutMs: number): Promise<void>;
  read(pick: Pick): Promise<{ count: number; value?: string }>;
  shot(): Promise<Buffer>;
  camera(): Promise<Camera>;
  pointer?(from: Point, to?: Point): Promise<void>;
  scroll?(deltaY: number, at?: Point): Promise<void>;
  /** Present when the app can be closed and opened again with its data. */
  restarts?: boolean;
  close(): Promise<void>;
};
/** Everything an adapter needs to open its app. */
export type Launch = {
  headed: boolean;
  manual: boolean;
  /** Disposable profile folder, or empty. */
  profile: string;
  url?: string;
  emulation?: string;
  app?: string;
  log: (event: string, detail: string) => void;
};
/** One line per control, in the same shape as a Playwright accessibility snapshot. */
export function describe(c: {
  role: string;
  name: string;
  id?: string;
  enabled?: boolean;
  on?: boolean;
  value?: string | null;
  at?: string;
}) {
  return (
    "- " +
    c.role +
    " " +
    JSON.stringify(c.name) +
    (c.id ? " [id=" + c.id + "]" : "") +
    (c.on ? " [on]" : "") +
    (c.enabled === false ? " [disabled]" : "") +
    (c.at ? " [at " + c.at + "]" : "") +
    (c.value && c.value !== c.name ? ": " + c.value.slice(0, 300) : "")
  );
}
