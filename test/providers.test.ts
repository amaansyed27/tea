import test from "node:test";
import assert from "node:assert/strict";
import { createToolkit } from "../src/tools/index.ts";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";

test("named targets, API checks, data and visual evidence", async () => {
  const dir = mkdtempSync(join(tmpdir(), "tea-test-")),
    kit = createToolkit();
  const service = createServer((_, res) => res.end('{"alive":true}'));
  await new Promise<void>((ok) => service.listen(0, "127.0.0.1", ok));
  try {
    process.env.TEA_CONFIG = join(dir, "targets.json");
    writeFileSync(
      process.env.TEA_CONFIG,
      JSON.stringify({
        requests: {
          health: {
            url: "http://127.0.0.1:" + (service.address() as AddressInfo).port,
          },
        },
        files: {
          draft: resolve("examples/draft.json"),
          preview: resolve("docs/blind-test.png"),
        },
        commands: { version: { file: process.execPath, args: ["--version"] } },
      }),
    );
    const check = async (name: string, input: object, expected = true) => {
      const result = (await kit.call("tea_" + name, input)) as {
        pass: boolean;
      };
      assert.equal(result.pass, expected);
    };
    await check("request", {
      name: "health",
      json: { path: ["alive"], expected: true },
    });
    await check("request", { name: "health", status: 404 }, false);
    await check("command", { name: "version", contains: "v" });
    await assert.rejects(kit.call("tea_command", { name: "unlisted" }));
    await check("json", {
      name: "draft",
      path: ["steps", "0", "op"],
      expected: "fill",
    });
    await check("text", {
      name: "draft",
      required: ["Field notes"],
      forbidden: ["secret"],
    });
    await check("artifact", { name: "preview" });
    await check("compare", { before: "preview", after: "preview" });
    assert.equal(
      ((await kit.call("tea_search", { schemas: true })) as unknown[]).length,
      kit.tools.length,
    );
  } finally {
    service.close();
    await kit.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
