import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { focusedPackage, parseNodes } from "../src/surfaces/android.ts";
import { captions, hasFfmpeg } from "../src/core/recording.ts";
import { createToolkit } from "../src/tools/index.ts";

const run = promisify(execFile);
const dir = mkdtempSync(join(tmpdir(), "tea-test-"));
process.env.TEA_RUNS = join(dir, "runs");
test.after(() => rmSync(dir, { recursive: true, force: true }));
const field = { role: "textbox", name: "Field notes", value: "sample" };

test("a missed step is not a verdict until nothing verifies it", async () => {
  const kit = createToolkit();
  const act = (action: object) => kit.call("tea_act", { action }) as any;
  try {
    await kit.call("tea_start", { target: "fixed" });
    await act({ op: "fill", ...field });
    const missed = await act({ op: "click", role: "button", name: "Save" });
    assert.equal(missed.status, "missed");
    assert.equal(missed.error.code, "not_found");
    assert.match(missed.error.message, /Did you mean button "Save draft"/);
    assert.match(missed.view, /Save draft/);
    await act({ op: "click", role: "button", name: "Save draft" });
    await act({ op: "value", ...field });
    const good: any = await kit.call("tea_finish");
    assert.equal(good.verdict, "pass");
    assert.equal(good.missed, 1);

    await kit.call("tea_start", { target: "fixed" });
    await act({ op: "visible", role: "button", name: "Save draft" });
    await act({ op: "click", role: "link", name: "Export" });
    const bad: any = await kit.call("tea_finish");
    assert.equal(bad.verdict, "blocked");
  } finally {
    await kit.close();
  }
});
test("any tool that reports pass or fail counts toward the verdict", async () => {
  const server = createServer((_, res) => {
    // This policy blocks injected script tags, so it also proves axe still runs.
    res.setHeader("content-security-policy", "default-src 'none'; img-src *");
    res.setHeader("content-type", "text/html");
    res.end(
      '<html lang="en"><title>T</title><main><h1>Hi</h1><img src="x"><img src="http://example.invalid/a.png"></main>',
    );
  });
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  const url = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
  const kit = createToolkit();
  try {
    await kit.call("tea_start", { url });
    const axe: any = await kit.call("tea_accessibility");
    assert.match(JSON.stringify(axe), /image-alt/);
    await kit.call("tea_check_text", { text: "Goodbye" });
    const result: any = await kit.call("tea_finish");
    assert.equal(result.verdict, "fail");
    assert.match(result.limits.join(), /blocked: http:\/\/example.invalid/);
  } finally {
    await kit.close();
    server.close();
  }
});
test("a blind session survives between commands, records and hides other tools", async () => {
  const env = { ...process.env, TEA_HOST_DIR: join(dir, "host") };
  const tea = async (...args: string[]) =>
    run(process.execPath, ["src/cli.ts", ...args], { env, windowsHide: true });
  const call = async (tool: string, input: object) =>
    JSON.parse((await tea("call", tool, JSON.stringify(input))).stdout).result;
  const goal = "Write a note and find it later";
  try {
    const { stdout: brief } = await tea(
      "blind",
      "--target",
      "broken",
      "--goal",
      goal,
    );
    assert.match(brief, new RegExp("1\\. " + goal));
    assert.doesNotMatch(brief, /broken fixture|Draft desk/);
    await call("tea_act", { action: { op: "fill", ...field } });
    assert.match((await call("tea_observe", {})).view, /sample/);
    await assert.rejects(call("tea_diagnostics", {}), (e: any) => {
      assert.equal(JSON.parse(e.stdout).error.code, "not_allowed");
      return true;
    });
    await call("tea_finding", {
      title: "The note is gone",
      kind: "broken",
      severity: 3,
      saw: "It said Saved, then the box was empty",
    });
    const wrong = {
      title: "Not real",
      kind: "polish",
      severity: 1,
      saw: "???",
    };
    const { number } = await call("tea_finding", wrong);
    await call("tea_finding_drop", { number, reason: "I misread it" });
    await call("tea_goal", { goal: 1, outcome: "gave_up" });
    // Something was reported broken, so it ends like any other failed test.
    const closed = await tea("close").catch((e) => e);
    assert.equal(closed.code, 1);
    const { result } = JSON.parse(closed.stdout);
    assert.equal(result.verdict, "fail");
    const report = readFileSync(result.report, "utf8");
    assert.match(report, /0 of 1 goal done, 1 problem found/);
    assert.match(report, /The note is gone/);
    assert.doesNotMatch(report.split("<details>")[0], /Not real/);
    assert.equal(result.goals[0].outcome, "gave_up");
    assert.equal(result.findings.length, 1);
    assert.ok(existsSync(result.findings[0].image));
    if (await hasFfmpeg()) {
      assert.ok(readFileSync(result.video).length > 1000);
      assert.match(report, /src="data:video\/mp4;base64,/);
    }
    assert.match((await tea("close")).stdout, /Nothing is open/);
  } finally {
    await tea("close").catch(() => {});
  }
});
test("captions cover the whole recording and can't inject styling", () => {
  const ass = captions(
    [
      { ms: 0, label: "click · {\\b1}Save" },
      { ms: 1500, label: "pass" },
    ],
    4000,
    { width: 1280, height: 720, bar: 48 },
  );
  assert.match(ass, /0:00:00\.00,0:00:01\.50,Step,,0,0,0,,click · b1 Save/);
  assert.match(ass, /0:00:01\.50,0:00:04\.00,Step,,0,0,0,,pass/);
});
test("an Android menu still belongs to the app under it", () => {
  const app = "mFocusedApp=ActivityRecord{1 u0 com.a.clock/.Main t5}";
  const popup = "mCurrentFocus=Window{2 u0 PopupWindow:3}\n" + app;
  assert.equal(focusedPackage(popup), "com.a.clock");
  const other = "mCurrentFocus=Window{2 u0 com.b.home/.Home}\n" + app;
  assert.equal(focusedPackage(other), "com.b.home");
  assert.equal(focusedPackage("mCurrentFocus=null\n" + app), undefined);
});
test("Android nodes keep names readable and hide passwords and other apps", () => {
  const node = (a: string) =>
    `<node package="com.a" class="android.widget.Button" clickable="true" enabled="true" bounds="[0,0][10,20]" ${a} />`;
  const nodes = parseNodes(
    node('text="Rock &amp; roll &#8226; 5"') +
      node('text="hunter2" password="true"') +
      node('text="Other"').replace("com.a", "com.b"),
    "com.a",
  );
  assert.deepEqual(
    nodes.map((n) => [n.label, n.role, n.at]),
    [["Rock & roll • 5", "button", { x: 5, y: 10 }]],
  );
});
