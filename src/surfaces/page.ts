import { TeaError } from "../core/errors.ts";
import type { Input, Pick, Surface } from "../core/surface.ts";
import type { Locator, Page } from "./playwright.ts";

const timedOut = (e: unknown) =>
  e instanceof Error && e.name === "TimeoutError";
/** Anything that ends up as a page: a site, an extension, Electron or a WebView. */
export function pageSurface(
  page: Page,
  rest: { info: string; close: () => Promise<void> } & Partial<Surface>,
): Surface {
  page.setDefaultTimeout(10000);
  const all = (s: Pick) =>
    s.role === "text"
      ? page.getByText(s.name, { exact: true })
      : page.getByRole(s.role as "button", { name: s.name, exact: true });
  const locate = (s: Pick) => (s.nth ? all(s).nth(s.nth - 1) : all(s));
  const label = (s: Pick) => s.role + " " + JSON.stringify(s.name);

  /** Names often carry a live count, so "Made" turns into "Made, 1". */
  async function similar(s: Pick) {
    const stem = s.name.split(",")[0].trim();
    if (s.role === "text" || !stem) return [];
    const near = page.getByRole(s.role as "button", { name: stem });
    const lines = await Promise.all(
      (await near.all()).slice(0, 3).map((l) => l.ariaSnapshot()),
    ).catch(() => []);
    return lines.map((l) => l.split("\n")[0].replace(/^- '?|'?:?$/g, ""));
  }
  async function choose(
    found: Locator,
    s: Extract<Input, { op: "fill" }>,
    timeout: number,
  ) {
    const options = await found.evaluate((e) =>
      [
        ...(e as unknown as { options: Iterable<{ text: string }> }).options,
      ].map((o) => o.text.trim()),
    );
    if (!options.includes(s.value))
      throw new TeaError(
        "not_found",
        label(s) + " has no option " + JSON.stringify(s.value),
        "Use one of: " + options.slice(0, 30).join(", ") + ".",
      );
    await found.selectOption({ label: s.value }, { timeout });
  }
  /** Click or fill one control, and say plainly why when that isn't possible. */
  async function act(s: Input, timeout: number) {
    if (s.op === "press") return page.keyboard.press(s.key);
    const found = locate(s);
    try {
      await found.first().waitFor({ state: "attached", timeout });
    } catch (e) {
      if (!timedOut(e)) throw e;
      const near = await similar(s);
      throw new TeaError(
        "not_found",
        "No " +
          label(s) +
          " on this screen." +
          (near.length ? " Did you mean " + near.join(" or ") + "?" : ""),
        near.length
          ? "Use the suggested role and name."
          : "Copy the role and name from the view. It may be on another screen or below, so try tea_scroll.",
      );
    }
    const count = await found.count();
    if (count > 1)
      throw new TeaError(
        "ambiguous",
        count + " controls match " + label(s),
        "Add nth, from 1 to " + count + ", in the order of the view.",
      );
    try {
      if (s.op === "click") await found.click({ timeout });
      else if (await found.evaluate((e) => e.tagName === "SELECT"))
        await choose(found, s, timeout);
      else await found.fill(s.value, { timeout });
    } catch (e) {
      if (/not an <input>|not editable/.test(String(e)))
        throw new TeaError(
          "not_supported",
          label(s) + " can't be typed into",
          "Click it and pick from what opens, or fill a textbox instead.",
        );
      if (!timedOut(e)) throw e;
      const covered = /intercepts pointer events/.test((e as Error).message);
      throw new TeaError(
        "not_supported",
        label(s) +
          (covered
            ? " is covered by something else"
            : " is there but can't be used right now"),
        covered
          ? "Close what is on top of it. tea_observe with image true shows it."
          : "It may be hidden, moving or disabled. Check what the screen asks for first.",
      );
    }
  }
  async function shot() {
    const secret = page.locator("input[type=password]");
    return page.screenshot({
      caret: "initial",
      timeout: 8000,
      ...((await secret.count()) && { mask: [secret] }),
    });
  }
  return {
    page,
    limits: [],
    settleMs: 10000,
    async view() {
      const tree = await page.locator("body").ariaSnapshot();
      // A row or cell is named after everything inside it, which follows anyway.
      return tree.replace(
        /^(\s*- )'?(row|cell|gridcell) "(?:[^"\\]|\\.)*"((?: \[[^\]]+\])*)'?:$/gm,
        "$1$2$3:",
      );
    },
    act,
    async read(s) {
      const shown = locate(s).filter({ visible: true });
      const count = await shown.count();
      if (!count) return { count };
      if (count > 1 && !s.nth) return { count, value: undefined };
      const value = await shown
        // What a person reads: a dropdown's label, a field's text, or the words.
        .evaluate((e: any) => {
          if (e.tagName === "SELECT") return e.selectedOptions[0]?.text;
          if (/^(INPUT|TEXTAREA)$/.test(e.tagName)) return e.value;
          return e.textContent.trim();
        })
        .catch(() => undefined);
      return { count, value: value ?? undefined };
    },
    shot,
    camera: async () => ({ grab: shot, stop: () => {} }),
    async pointer(from, to) {
      const size = await page.evaluate(() => ({
        w: innerWidth,
        h: innerHeight,
      }));
      for (const p of [from, to])
        if (p && (p.x >= size.w || p.y >= size.h))
          throw new TeaError(
            "invalid_input",
            `${p.x},${p.y} is outside the ${size.w}x${size.h} page`,
            "Use a point from the latest picture.",
          );
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      try {
        if (to) await page.mouse.move(to.x, to.y, { steps: 12 });
      } finally {
        await page.mouse.up();
      }
    },
    async scroll(deltaY, at) {
      if (at) await page.mouse.move(at.x, at.y);
      await page.mouse.wheel(0, deltaY);
    },
    ...rest,
  };
}
/** Log what the app complains about. Not used while a person is being observed. */
export function listen(
  page: Page,
  log: (event: string, detail: string) => void,
) {
  const short = (s: string) => s.split("\n")[0].slice(0, 200);
  page.on("pageerror", (e) =>
    log("page error", short(e.name + ": " + e.message)),
  );
  page.on("console", (m) => {
    // The browser repeats every failed request here. Those are logged below.
    if (m.type() === "error" && !m.text().startsWith("Failed to load resource"))
      log("console error", short(m.text()));
  });
  page.on("response", (r) => {
    if (r.status() >= 400)
      log("HTTP error", r.status() + " · " + new URL(r.url()).pathname);
  });
}
