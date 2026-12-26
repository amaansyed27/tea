import { appendFileSync, mkdtempSync } from "node:fs";
import { join } from "node:path";
import { runsFolder } from "./paths.ts";

export type Entry = {
  ms: number;
  event: string;
  detail: string;
  image?: string;
  videoMs?: number;
};
/** The append-only record of one run. */
export class Journal {
  readonly dir: string;
  readonly path: string;
  readonly entries: Entry[] = [];
  private start = performance.now();
  constructor(name: string) {
    this.dir = mkdtempSync(
      join(runsFolder(), name.replace(/[^\w-]/g, "_") + "-"),
    );
    this.path = join(this.dir, "events.jsonl");
  }
  elapsed() {
    return Math.round(performance.now() - this.start);
  }
  add(row: Omit<Entry, "ms">) {
    const entry = { ms: this.elapsed(), ...row };
    this.entries.push(entry);
    appendFileSync(this.path, JSON.stringify(entry) + "\n");
    return entry;
  }
  only(...events: string[]) {
    return this.entries.filter((e) => events.includes(e.event));
  }
}
