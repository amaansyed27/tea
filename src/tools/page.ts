import axe from "axe-core";
import { z } from "zod";
import { file } from "../core/config.ts";
import { TeaError } from "../core/errors.ts";
import type { Session } from "../core/session.ts";
import { point, tool } from "../core/tool.ts";

/** Looks at the open app in ways that go beyond its list of controls. */
export function pageTools(current: () => Session) {
  const page = () => current().page;
  const missing = (what: string) =>
    new TeaError(
      "not_supported",
      what + " is not available for " + current().target + " apps",
      "Use tea_act on a control from the view.",
    );
  return [
    tool(
      "upload",
      "Choose a file named in tea.json in a page's file input. Give label when there are several inputs.",
      { name: z.string(), label: z.string().optional() },
      async ({ name, label }) => {
        const input = label
          ? page().getByLabel(label, { exact: true })
          : page().locator("input[type=file]");
        if (
          (await input.count()) !== 1 ||
          (await input.getAttribute("type")) !== "file"
        )
          throw new TeaError(
            "ambiguous",
            "Expected exactly one file input",
            "Pass the label of the file input.",
          );
        current().replayable = false;
        await input.setInputFiles(file(name));
        current().log("upload", name);
        return { dispatched: true };
      },
    ),
    tool(
      "accessibility",
      "Run axe accessibility checks in the current document. Automated findings require human review.",
      {},
      async () => {
        const p = page();
        // Evaluated and not injected as a tag, so a page's own CSP can't block it.
        await p.evaluate(axe.source);
        const r = await p.evaluate(async () => {
          const a = await (window as any).axe.run();
          return {
            incomplete: a.incomplete.length,
            violations: a.violations.map((x: any) => ({
              rule: x.id,
              impact: x.impact,
              help: x.help,
              count: x.nodes.length,
              target: x.nodes[0].target,
            })),
          };
        });
        current().log("axe", r.violations.length + " violated rules");
        return r;
      },
      { reads: true },
    ),
    tool(
      "layout",
      "Find viewport overflow, clipped text candidates and document dimensions.",
      {},
      () =>
        page().evaluate(() => {
          const issues = [];
          // Measured from the page's edge, wherever it is scrolled to.
          const past = (e: Element) => {
            const r = e.getBoundingClientRect();
            const left = Math.round(-(r.left + scrollX));
            const right = Math.round(r.right + scrollX - innerWidth);
            return Math.max(left, right, 0);
          };
          for (const e of document.querySelectorAll<HTMLElement>("body *")) {
            const r = e.getBoundingClientRect(),
              s = getComputedStyle(e);
            if (!r.width || !r.height || s.visibility === "hidden") continue;
            const beyond = past(e);
            // Everything inside a wide element is wide too. Name only the cause.
            const outside =
              beyond > 1 &&
              !(e.parentElement && past(e.parentElement) >= beyond);
            const clipped =
              e.scrollWidth > e.clientWidth + 1 &&
              ["hidden", "clip"].includes(s.overflowX);
            if (outside || clipped)
              issues.push({
                tag: e.tagName.toLowerCase(),
                name: (e.getAttribute("aria-label") || e.innerText || "")
                  .replace(/\s+/g, " ")
                  .slice(0, 60),
                ...(outside && { pixelsOutside: beyond }),
                ...(clipped && { clipped }),
              });
            if (issues.length >= 20) break;
          }
          return {
            width: innerWidth,
            height: innerHeight,
            documentWidth: document.documentElement.scrollWidth,
            issues,
          };
        }),
      { reads: true },
    ),
    tool(
      "viewport",
      "Resize a browser viewport for responsive layout checks.",
      {
        width: z.number().int().min(240).max(3840),
        height: z.number().int().min(240).max(2160),
      },
      async (size) => {
        await page().setViewportSize(size);
        // A real small screen starts at the left edge.
        await page().evaluate(() => scrollTo(0, scrollY));
        current().replayable = false;
        current().log("resize", size.width + " × " + size.height);
        return size;
      },
    ),
    tool(
      "performance",
      "Inspect navigation timing and resource totals in the current document.",
      {},
      () =>
        page().evaluate(() => {
          const nav = performance.getEntriesByType(
            "navigation",
          )[0] as PerformanceNavigationTiming;
          const resources = performance.getEntriesByType(
            "resource",
          ) as PerformanceResourceTiming[];
          return {
            domReadyMs: nav?.domContentLoadedEventEnd,
            loadMs: nav?.loadEventEnd,
            resources: resources.length,
            transferBytes: resources.reduce((n, r) => n + r.transferSize, 0),
          };
        }),
      { reads: true },
    ),
    tool(
      "frames",
      "Sample animation frame intervals in a foreground canvas, game or animated interface.",
      { durationMs: z.number().int().min(200).max(5000).default(1000) },
      ({ durationMs }) =>
        page().evaluate(
          (ms) =>
            new Promise((ok, fail) => {
              const samples: number[] = [];
              let start = 0,
                last = 0;
              const timer = setTimeout(
                () =>
                  fail(
                    Error("No frame data. Bring the page to the foreground."),
                  ),
                ms + 2500,
              );
              function frame(t: number) {
                if (!start) start = t;
                if (last) samples.push(t - last);
                last = t;
                if (t - start < ms) {
                  requestAnimationFrame(frame);
                  return;
                }
                clearTimeout(timer);
                samples.sort((a, b) => a - b);
                ok({
                  count: samples.length,
                  elapsedMs: t - start,
                  p95Ms: samples[Math.floor(samples.length * 0.95)],
                  over33ms: samples.filter((x) => x > 33).length,
                });
              }
              requestAnimationFrame(frame);
            }),
          durationMs,
        ),
      { reads: true },
    ),
    tool(
      "pointer",
      "Click or drag at a point in a page or Android screen. Use when a control has no name, or on canvas and games.",
      { from: point, to: point.optional() },
      async ({ from, to }) => {
        const s = current();
        if (!s.app.pointer) throw missing("tea_pointer");
        await s.app.pointer(from, to);
        s.replayable = false;
        s.log(
          "pointer",
          from.x + "," + from.y + (to ? " → " + to.x + "," + to.y : ""),
        );
        return { dispatched: true };
      },
    ),
    tool(
      "scroll",
      "Scroll a page or Android screen. Positive moves down. Give at to scroll the panel under that point.",
      {
        deltaY: z.number().int().min(-5000).max(5000),
        at: point.optional(),
      },
      async ({ deltaY, at }) => {
        const s = current();
        if (!s.app.scroll) throw missing("tea_scroll");
        await s.app.scroll(deltaY, at);
        s.replayable = false;
        s.log("scroll", String(deltaY));
        return { dispatched: true };
      },
    ),
    tool(
      "check_text",
      "Wait for text to appear anywhere on a page and record a check. For slow or partial text.",
      {
        text: z.string().min(1).max(500),
        timeoutMs: z.number().min(100).max(30000).default(5000),
      },
      async ({ text, timeoutMs }) => {
        current().replayable = false;
        try {
          await page()
            .getByText(text, { exact: false })
            .first()
            .waitFor({ state: "visible", timeout: timeoutMs });
          return { pass: true };
        } catch (e) {
          if (
            !(e instanceof Error && e.name === "TimeoutError") ||
            page().isClosed()
          )
            throw e;
          return { pass: false };
        }
      },
    ),
    tool(
      "offline",
      "Switch the disposable web context offline or online for recovery checks.",
      { offline: z.boolean() },
      async ({ offline }) => {
        if (current().target !== "web") throw missing("tea_offline");
        await page().context().setOffline(offline);
        current().replayable = false;
        current().log("network", offline ? "offline" : "online");
        return { offline };
      },
    ),
    tool(
      "diagnostics",
      "Show the last 30 events of this run: steps, timings, page errors and failed requests.",
      {},
      () => current().entries.slice(-30),
      { reads: true },
    ),
  ];
}
