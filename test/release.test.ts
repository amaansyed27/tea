import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { command, server } from "../src/core/command.ts";

const json = (path: string) => JSON.parse(readFileSync(path, "utf8"));

test("npm and the MCP registry are told the same thing", () => {
  const npm = json("package.json");
  const mcp = json("server.json");
  assert.equal(mcp.name, npm.mcpName);
  assert.deepEqual(
    [mcp.version, mcp.packages[0].version, mcp.packages[0].identifier],
    [npm.version, npm.version, npm.name],
  );
  assert.ok(mcp.description.length <= 100);
});

test("a client set up through npx never points at npm's cache", () => {
  const cached =
    "C:\\npm-cache\\_npx\\1a2b\\node_modules\\tea-agents\\dist\\cli.js";
  assert.match(command(cached), /^npx -y tea-agents@\d/);
  for (const platform of ["win32", "linux"] as const) {
    const { command: run, args } = server(cached, platform);
    assert.doesNotMatch([run, ...args].join(" "), /_npx/);
    assert.equal(run, platform === "win32" ? "cmd" : "npx");
  }
  const own = "/work/tea/src/cli.ts";
  assert.deepEqual(server(own).args, [own, "mcp"]);
});
