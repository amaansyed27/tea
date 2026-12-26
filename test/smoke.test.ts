import test from "node:test";
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { Session } from "../src/core/session.ts";
import { readFileSync, existsSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
test("MCP client can distinguish a lying save message from durable data", async () => {
  const c = new Client({ name: "tester", version: "1" });
  await c.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: ["src/cli.ts", "mcp"],
      env: { ...(process.env as Record<string, string>) },
    }),
  );
  try {
    async function call(name: string, args = {}) {
      const r = await c.callTool({ name, arguments: args });
      const content = r.content as { text: string }[];
      assert.ok(!r.isError, content[0].text);
      return JSON.parse(content[0].text);
    }
    assert.ok((await call("tea_discover")).targets.includes("fixed"));
    for (const target of ["broken", "fixed"]) {
      await call("tea_start", { target });
      const act = (action: object) => call("tea_act", { action });
      const field = { role: "textbox", name: "Field notes", value: "sample" };
      await act({ op: "fill", ...field });
      await act({ op: "click", role: "button", name: "Save draft" });
      assert.match(
        (await call("tea_observe", { image: target === "fixed" })).view,
        /Saved/,
      );
      const batch = await call("tea_run", {
        steps: [{ op: "reload" }, { op: "value", ...field }, { op: "reload" }],
      });
      assert.equal(batch.results.length, target === "fixed" ? 3 : 2);
      await call("tea_mark", { note: "<b>test</b>" });
      const result = await call(
        "tea_finish",
        target === "fixed" ? { html: true } : {},
      );
      assert.equal(result.verdict, target === "fixed" ? "pass" : "fail");
      assert.ok(existsSync(result.events));
      if (target === "fixed")
        assert.match(readFileSync(result.report, "utf8"), /&lt;b&gt;/);
      else {
        assert.equal(result.report, undefined);
        assert.match(result.failures[0].detail, /received 0/);
        assert.doesNotMatch(readFileSync(result.events, "utf8"), /"capture"/);
      }
    }
  } finally {
    await c.close();
  }
});
test("loopback application can be inspected without sending input", async () => {
  const server = createServer((req, res) => {
    res.setHeader("Content-Type", "text/html");
    res.end("<button>Continue</button>");
  });
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  process.env.TEA_URL =
    "http://127.0.0.1:" + (server.address() as AddressInfo).port;
  const s = new Session("web");
  try {
    await s.open();
    assert.match(await s.observe(), /Continue/);
    s.manual = true;
    await assert.rejects(s.run({ op: "press", key: "Enter" }), /disabled/);
  } finally {
    server.close();
    assert.equal((await s.finish())?.verdict, "inconclusive");
  }
  assert.ok(!existsSync(s.profile));
});
