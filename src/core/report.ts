import { createHash } from "node:crypto";
import { existsSync, readFileSync, statSync } from "node:fs";
import { basename, join } from "node:path";
import type { Entry } from "./journal.ts";
import type { Session } from "./session.ts";

const escape = (s: string) =>
  s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
/** Mail and chat refuse bigger files, so a longer video stays beside the report. */
const EMBED_LIMIT = 20 * 1024 * 1024;
const clock = (ms: number) =>
  Math.floor(ms / 60000) +
  ":" +
  String(Math.floor(ms / 1000) % 60).padStart(2, "0");
const many = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const severity = ["", "Cosmetic", "Minor", "Major", "Stops the user"];
const outcomes: Record<string, string> = {
  done: "Done",
  partly: "Partly",
  gave_up: "Gave up",
};
const verdicts: Record<string, string> = {
  pass: "Passed",
  fail: "Failed",
  blocked: "Could not finish",
  inconclusive: "Nothing was checked",
};

function embed(path: string, type: string) {
  if (!existsSync(path)) return undefined;
  if (statSync(path).size > EMBED_LIMIT) return basename(path);
  return `data:${type};base64,` + readFileSync(path).toString("base64");
}
/** Clicking a problem plays the moments before it. */
const script = `const video=document.querySelector("video");
for(const b of document.querySelectorAll("[data-at]"))b.onclick=()=>{
video.currentTime=Math.max(0,b.dataset.at/1000-3);video.play();
video.scrollIntoView({block:"nearest"});
document.querySelector("[aria-current]")?.removeAttribute("aria-current");
b.setAttribute("aria-current","true")};`;
const style = `:root{color-scheme:light dark;--bg:#fcf8f5;--ink:#191b1d;--soft:#5d5f61;--line:#e3dcd6;--link:#0e4490;--bad:#a4402a;--on:#f1ebe5}
@media(prefers-color-scheme:dark){:root{--bg:#191b1d;--ink:#fcf8f5;--soft:#a9a7a5;--line:#34373a;--link:#a8daf9;--bad:#f0a184;--on:#26292c}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.5 system-ui,sans-serif}
header{display:flex;justify-content:space-between;gap:24px;padding:14px 28px;border-bottom:1px solid var(--line);font-size:14px;color:var(--soft)}
header b{color:var(--ink)}
main{display:grid;grid-template-columns:minmax(0,1.25fr) minmax(360px,1fr);align-items:start}
.stage{position:sticky;top:0;padding:28px}
.stage:empty{display:none}.stage:empty+.said{grid-column:1/-1;border:0}
video,img{display:block;width:100%;max-height:calc(100vh - 56px);object-fit:contain;object-position:top left}
.said{padding:28px 36px 64px 28px;border-left:1px solid var(--line);min-height:100vh;max-width:820px}
h1{font-size:34px;font-weight:400;line-height:1.15;letter-spacing:-.02em;margin:0 0 6px;overflow-wrap:anywhere}
h2{font-size:14px;font-weight:600;margin:36px 0 4px}p{margin:0}.soft{color:var(--soft)}.bad{color:var(--bad)}
ol,ul{list-style:none;margin:0;padding:0}li{border-top:1px solid var(--line);overflow-wrap:anywhere}
li>div,li>button{display:grid;grid-template-columns:1fr auto;gap:4px 20px;width:100%;padding:14px 0;text-align:left}
li p{grid-column:1/-1}
button{appearance:none;border:0;background:none;color:inherit;font:inherit;cursor:pointer}
button:hover strong,button[aria-current] strong{color:var(--link)}button:focus-visible{outline:2px solid var(--link);outline-offset:2px}
button[aria-current]{background:var(--on);box-shadow:-12px 0 var(--on),12px 0 var(--on)}
strong{font-weight:600}time{font-variant-numeric:tabular-nums;color:var(--link);white-space:nowrap}
summary{cursor:pointer;margin-top:36px;font-size:14px;font-weight:600}
details li{display:grid;grid-template-columns:52px 110px 1fr;gap:12px;padding:6px 0;font-size:14px}
@media(max-width:900px){main{display:block}.stage{position:static;padding:16px}.said{border:0;padding:16px;min-height:0}header{padding:12px 16px}h1{font-size:28px}}`;

/** One file that opens anywhere: the video, and next to it everything found in it. */
export function render(
  s: Session,
  result: { verdict: string; limits: string[]; name: string },
) {
  const film = embed(join(s.dir, "session.mp4"), "video/mp4");
  const last = s.entries.findLast((e) => e.image)?.image;
  const still = !film && last ? embed(join(s.dir, last), "image/png") : "";
  const findings = s.findings
    .filter((f) => !f.dropped)
    .toSorted((a, b) => b.severity - a.severity);
  const done = s.goals.filter((g) => g.outcome === "done").length;
  const headline = s.goals.length
    ? `${done} of ${many(s.goals.length, "goal")} done, ${many(findings.length, "problem")} found`
    : verdicts[result.verdict];
  const checks = s.journal.only("pass", "fail");
  const jump = (at: number | undefined, inside: string) =>
    film && at !== undefined
      ? `<button data-at="${at}">${inside}</button>`
      : `<div>${inside}</div>`;
  const goals = s.goals.map(
    (g) =>
      `<li><div><strong>${escape(g.goal)}</strong><span class="${g.outcome === "done" ? "soft" : "bad"}">${outcomes[g.outcome ?? ""] ?? "Not reported"}</span>${g.note ? `<p class="soft">${escape(g.note)}</p>` : ""}</div></li>`,
  );
  const problems = findings.map((f) => {
    const seen = film && f.videoMs !== undefined;
    const at = seen ? `<time>▶ ${clock(f.videoMs!)}</time>` : "<span></span>";
    return `<li>${jump(f.videoMs, `<strong>${escape(f.title)}</strong>${at}<p>${escape(f.saw)}</p>${f.expected ? `<p class="soft">Expected: ${escape(f.expected)}</p>` : ""}<p class="${f.severity > 2 ? "bad" : "soft"}">${severity[f.severity]} · ${escape(f.kind)}</p>`)}</li>`;
  });
  const checked = checks.map(
    (e) =>
      `<li>${jump(e.videoMs, `<strong>${escape(e.detail)}</strong><span class="${e.event === "fail" ? "bad" : "soft"}">${e.event === "fail" ? "Failed" : "Held"}</span>`)}</li>`,
  );
  const line = (e: Entry) =>
    `<li><span class="soft">${clock(e.videoMs ?? e.ms)}</span><span>${escape(e.event)}</span><span>${escape(e.detail)}</span></li>`;
  const section = (title: string, rows: string[]) =>
    rows.length ? `<h2>${title}</h2><ol>${rows.join("")}</ol>` : "";
  const hash = createHash("sha256").update(script).digest("base64");
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(result.name)} · TEA</title>
<meta http-equiv="Content-Security-Policy" content="default-src 'none';img-src data: 'self' file:;media-src data: 'self' file:;style-src 'unsafe-inline';script-src 'sha256-${hash}'">
<style>${style}</style>
<header><span><b>TEA</b> ${s.goals.length ? "Blind test" : "Test"}</span><span>${new Date().toLocaleDateString("en-GB", { dateStyle: "long" })}</span></header>
<main><div class="stage">${film ? `<video controls playsinline src="${film}"></video>` : still ? `<img alt="The app at the end" src="${still}">` : ""}</div>
<div class="said"><h1>${escape(headline)}</h1><p class="soft">${escape(result.name)}</p>
${section("What went wrong", problems)}${section("What the tester wanted", goals)}${section("What was checked", checked)}
${result.limits.length ? `<h2>What this can't show</h2><ul>${result.limits.map((l) => `<li><div><p class="soft">${escape(l)}</p></div></li>`).join("")}</ul>` : ""}
<details><summary>Every step</summary><ol>${s.entries.slice(1).map(line).join("")}</ol></details></div></main>
${film ? `<script>${script}</script>` : ""}</html>`;
}
