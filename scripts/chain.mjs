// Qualify a command -> HTTP service -> durable artifact without external services.
import { createToolkit } from "../src/tools/index.ts";
import { createServer } from "node:http";
import { once } from "node:events";
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import assert from "node:assert/strict";
const root = mkdtempSync(join(tmpdir(), "tea-chain-"));
const kit = createToolkit();
const file = join(root, "out.json");
let faulty = false;
const service = createServer((req, res) => {
  const rows = JSON.parse(readFileSync(file, "utf8"));
  if (req.method === "POST") {
    if (faulty || !rows.includes(req.url)) rows.push(req.url);
    writeFileSync(file, JSON.stringify(rows));
  }
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify({ count: rows.length }));
});
try {
  service.listen(0, "127.0.0.1");
  await once(service, "listening");
  const url = "http://127.0.0.1:" + service.address().port + "/order/14";
  process.env.TEA_CONFIG = join(root, "targets.json");
  writeFileSync(
    process.env.TEA_CONFIG,
    JSON.stringify({
      commands: {
        submit: {
          file: process.execPath,
          args: [
            "--input-type=module",
            "-e",
            `const r=await fetch('${url}',{method:'POST'});if(!r.ok)process.exit(1);console.log(await r.text())`,
          ],
        },
      },
      requests: { count: { url } },
      files: { rows: "out.json" },
    }),
  );
  for (faulty of [true, false]) {
    writeFileSync(file, "[]");
    for (let i = 0; i < 2; i++)
      assert.equal(
        (await kit.call("tea_command", { name: "submit" })).pass,
        true,
      );
    const api = await kit.call("tea_request", {
      name: "count",
      json: { path: ["count"], expected: 1 },
    });
    const stored = await kit.call("tea_json", {
      name: "rows",
      path: ["length"],
      expected: 1,
    });
    assert.equal(api.pass, !faulty);
    assert.equal(stored.pass, !faulty);
    console.log(JSON.stringify({ faulty, api, stored }));
  }
} finally {
  service.close();
  await kit.close();
  rmSync(root, { recursive: true, force: true });
}
