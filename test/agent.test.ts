import test from "node:test";
import assert from "node:assert/strict";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { update } from "../src/core/view.ts";
import { apply, plan, summary } from "../src/setup/setup.ts";
import { createToolkit } from "../src/tools/index.ts";

const dir = mkdtempSync(join(tmpdir(), "tea-agent-"));
test.after(() => rmSync(dir, { recursive: true, force: true }));

test("an agent that only has MCP learns how to work and how to recover", async () => {
  const c = new Client({ name: "agent", version: "1" });
  await c.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: ["src/cli.ts", "mcp"],
      env: { ...(process.env as Record<string, string>), TEA_RUNS: dir },
    }),
  );
  const fails = async (name: string, args: object) => {
    const r: any = await c.callTool({ name, arguments: args as any });
    assert.ok(r.isError, name + " should fail");
    const { error } = JSON.parse(r.content[0].text);
    assert.ok(error.next.length > 10);
    return error;
  };
  try {
    assert.match(c.getInstructions()!, /tea_start/);
    const { tools } = await c.listTools();
    // The list is paid for in every conversation. Keep it small.
    assert.ok(JSON.stringify(tools).length < 26000);
    assert.ok(tools.every((t) => t.inputSchema.type === "object"));
    assert.equal((await fails("tea_observe", {})).code, "no_session");
    const far = await fails("tea_start", { url: "https://example.com" });
    assert.equal(far.code, "not_allowed");
    const down = await fails("tea_start", { url: "http://127.0.0.1:9" });
    assert.doesNotMatch(down.message, /Call log/);
    const wrong = await fails("tea_act", { action: { op: "click" } });
    assert.match(wrong.message, /action\.role: needed for click/);
    const typo = await fails("tea_click", {});
    assert.equal(typo.code, "unknown_tool");
    const app = await fails("tea_start", { app: "clock" });
    assert.match(app.next, /apps in .*tea\.json/);
  } finally {
    await c.close();
  }
});
test("a step reports what changed, and says so when nothing did", () => {
  const list = Array.from({ length: 80 }, (_, i) => `- listitem: Row ${i}`);
  const before = list.join("\n");
  const after = [...list.slice(1), "- status: Saved"].join("\n");
  assert.deepEqual(update(before, before), { changed: "nothing" });
  assert.deepEqual(update(before, after), {
    changed: { added: "- status: Saved", removed: "- listitem: Row 0" },
  });
  const table = before + '\n- row:\n  - cell "Lunch"\n  - cell "180"';
  assert.deepEqual(update(table, table.replace("180", "181")), {
    changed: {
      added: '- row:\n  - cell "Lunch"\n  - cell "181"',
      removed: '- row:\n  - cell "Lunch"\n  - cell "180"',
    },
  });
  const grouped = before + '\n- rowgroup:\n  - row:\n    - cell "Tea"';
  const row = '\n  - row:\n    - cell "Milk"';
  assert.deepEqual(update(grouped, grouped + row), {
    changed: { added: row.slice(1) },
  });
  assert.ok("view" in update(before, before.replaceAll("Row", "Line")));
  assert.ok("view" in update(undefined, before));
});
test("setup keeps what people had, backs it up and settles after one run", () => {
  const home = join(dir, "home");
  const put = (path: string, text: string) => {
    mkdirSync(join(home, path, ".."), { recursive: true });
    writeFileSync(join(home, path), text);
  };
  const get = (path: string) => readFileSync(join(home, path), "utf8");
  put(".claude/settings.json", "{}");
  put(
    ".claude.json",
    '{"theme":"dark","mcpServers":{"other":{"command":"x"}}}',
  );
  put(
    ".codex/config.toml",
    '# mine\nmodel = "a"\n\n[mcp_servers.tea]\ncommand = "old"\nargs = ["old"]\nenabled = true\n\n[tui]\nx = 1\n',
  );
  put(".cursor/mcp.json", "{ // comment\n}");

  const first = plan(undefined, home);
  assert.deepEqual(
    summary(first).map((c) => [c.client, c.what, c.state]),
    [
      ["claude", "mcp", "add"],
      ["claude", "skill", "add"],
      ["codex", "mcp", "update"],
      ["codex", "skill", "add"],
      ["cursor", "mcp", "manual"],
      ["cursor", "skill", "add"],
    ],
  );
  assert.ok(
    !existsSync(join(home, ".claude/skills")),
    "planning writes nothing",
  );
  const backup = apply(first, home)!;

  const claude = JSON.parse(get(".claude.json"));
  assert.equal(claude.theme, "dark");
  assert.deepEqual(Object.keys(claude.mcpServers), ["other", "tea"]);
  const codex = get(".codex/config.toml");
  assert.match(codex, /^# mine\nmodel = "a"/);
  assert.match(codex, /args = \[.*"mcp"\]\nenabled = true\n\n\[tui\]\nx = 1/);
  assert.doesNotMatch(codex, /old/);
  assert.equal(get(".cursor/mcp.json"), "{ // comment\n}");
  assert.match(
    get(".claude/skills/tea/SKILL.md"),
    /^node ".*cli\.ts" call tea_start/m,
  );
  assert.equal(readdirSync(backup).length, 2);
  assert.ok(
    summary(plan(["claude", "codex"], home)).every(
      (c) => c.state === "current",
    ),
  );
  assert.throws(() => plan(["emacs"], home), /no automatic setup for emacs/);
});
test("the skill and docs only name tools and options that exist", () => {
  const known = new Set(createToolkit().tools.map((t) => t.name));
  const files = readdirSync(".", { recursive: true, encoding: "utf8" }).filter(
    (f) => /^skills[\\/].*\.md$|^docs[\\/][^\\/]+\.md$|^README\.md$/.test(f),
  );
  assert.ok(files.length > 5);
  for (const f of files)
    for (const [name] of readFileSync(f, "utf8").matchAll(/\btea_[a-z_]+\b/g))
      assert.ok(known.has(name), f + " mentions " + name);
});
test("lists, dropdowns and pictures behave as an agent expects", async () => {
  const row = (n: string) =>
    `<tr><td>${n}</td><td>Food</td><td><button>Edit ${n}</button></td></tr>`;
  const server = createServer((_, res) => {
    res.setHeader("content-type", "text/html");
    res.end(
      `<select aria-label="Category"><option value="1">Food<option value="2">Bills</select>
       <table>${["Chai", "Rice", "Milk"].map(row).join("")}</table>
       <div style="width:3000px"><p>Wide</p></div>`,
    );
  });
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  process.env.TEA_RUNS = dir;
  const kit = createToolkit();
  const act = (action: object, image = false) =>
    kit.call("tea_act", { action, image });
  const box = { role: "combobox", name: "Category" };
  try {
    const { port } = server.address() as AddressInfo;
    const { view } = await kit.call("tea_start", {
      url: "http://127.0.0.1:" + port,
    });
    assert.match(view, /- row:\n\s+- cell "Chai"/);
    const wrong = await act({ op: "fill", ...box, value: "Fun" });
    assert.match(wrong.error.next, /Food, Bills/);
    const picked = await act({ op: "fill", ...box, value: "Bills" }, true);
    assert.equal(picked.status, "dispatched");
    const held = await act({ op: "value", ...box, value: "Bills" });
    assert.equal(held.status, "pass");
    const list = await kit.call("tea_run", {
      steps: [
        { op: "gone", role: "button", name: "Edit Tea" },
        { op: "gone", role: "button", name: "Edit Rice" },
        { op: "reload" },
      ],
    });
    assert.deepEqual(list.results, ["pass", "fail"]);
    assert.equal(list.notRun, 1);
    const { issues } = await kit.call("tea_layout");
    assert.deepEqual(
      issues.map((i: any) => i.tag),
      ["div"],
    );
    const report = { kind: "polish", severity: 1, saw: "It is wide" };
    await kit.call("tea_finding", {
      title: "Wide",
      ...report,
      picture: picked.path,
    });
    const result = await kit.call("tea_finish");
    assert.equal(result.findings[0].image, picked.path);
  } finally {
    await kit.close();
    server.close();
  }
});

test("a blind tester sees no errors that a person could not see", async () => {
  const server = createServer((_, res) => {
    res.setHeader("content-type", "text/html");
    res.end(`<button onclick="throw Error('secret cause')">Save</button>`);
  });
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  process.env.TEA_RUNS = dir;
  const kit = createToolkit();
  const { port } = server.address() as AddressInfo;
  const url = "http://127.0.0.1:" + port;
  const action = { op: "click", role: "button", name: "Save" };
  try {
    await kit.call("tea_blind", { url, goals: ["Save something"] });
    const seen = await kit.call("tea_act", { action });
    assert.equal(seen.status, "dispatched");
    assert.doesNotMatch(JSON.stringify(seen), /secret cause/);
    await kit.call("tea_goal", { goal: 1, outcome: "partly" });
    const result = await kit.call("tea_finish");
    assert.match(result.appErrors[0], /secret cause/);
    assert.equal(result.verdict, "inconclusive");
  } finally {
    await kit.close();
    server.close();
  }
});
