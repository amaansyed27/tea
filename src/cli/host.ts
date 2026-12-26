import { spawn } from "node:child_process";
import { randomBytes, timingSafeEqual } from "node:crypto";
import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { dirname, join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { TeaError, explain, type Problem } from "../core/errors.ts";
import { workspace } from "../core/paths.ts";

// One background process per project keeps an app open between shell commands.
const IDLE_MS = 45 * 60 * 1000;
type Address = { port: number; token: string };
/** Looks upwards like git does, so it also works from a subfolder. */
function noteFile() {
  const { TEA_HOST_DIR } = process.env;
  if (TEA_HOST_DIR) {
    mkdirSync(TEA_HOST_DIR, { recursive: true });
    return join(TEA_HOST_DIR, "host.json");
  }
  for (let dir = resolve("."); ; dir = dirname(dir)) {
    const file = join(dir, ".tea", "host.json");
    if (existsSync(file)) return file;
    if (dir === dirname(dir)) return join(workspace(), "host.json");
  }
}
async function send(to: Address, path: string, body?: unknown) {
  const res = await fetch("http://127.0.0.1:" + to.port + path, {
    method: "POST",
    headers: { authorization: "Bearer " + to.token },
    body: JSON.stringify(body ?? {}),
  });
  const reply = await res.json();
  if (!res.ok) {
    const { code, message, next } = reply.error as Problem;
    throw new TeaError(code, message, next);
  }
  return reply.result;
}
/** The running host, or undefined. Clears the note a crashed one left behind. */
export async function findHost() {
  const file = noteFile();
  let to: Address;
  try {
    to = JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return undefined;
  }
  try {
    await send(to, "/ping");
  } catch {
    rmSync(file, { force: true });
    return undefined;
  }
  return {
    call: (tool: string, input: unknown): Promise<any> =>
      send(to, "/call", { tool, input }),
    close: () => send(to, "/close"),
  };
}
export async function openHost() {
  const running = await findHost();
  if (running) return running;
  const path = join(dirname(noteFile()), "host.log");
  const log = openSync(path, "w");
  const child = spawn(process.execPath, [process.argv[1], "host"], {
    detached: true,
    windowsHide: true,
    stdio: ["ignore", log, log],
  });
  closeSync(log);
  child.unref();
  for (let i = 0; i < 80; i++) {
    await delay(150);
    const host = await findHost();
    if (host) return host;
    if (child.exitCode !== null) break;
  }
  throw new TeaError(
    "failed",
    "TEA's background process did not start",
    "Read " + path + ".",
  );
}
export async function runHost() {
  const { createToolkit } = await import("../tools/index.ts");
  const kit = createToolkit("cli");
  const file = noteFile();
  const token = randomBytes(24).toString("hex");
  const secret = Buffer.from("Bearer " + token);
  let tail: Promise<unknown> = Promise.resolve();
  let idle: ReturnType<typeof setTimeout>;
  const server = createServer(async (req, res) => {
    const reply = (code: number, body: object) => {
      res.writeHead(code, { "content-type": "application/json" });
      res.end(JSON.stringify(body));
    };
    const given = Buffer.from(req.headers.authorization || "");
    if (given.length !== secret.length || !timingSafeEqual(given, secret))
      return reply(401, {});
    let body = "";
    for await (const chunk of req) body += chunk;
    if (req.url === "/ping") return reply(200, { result: true });
    clearTimeout(idle);
    idle = setTimeout(quit, IDLE_MS);
    // One call at a time, as over MCP.
    const work = tail.then(async () => {
      if (req.url === "/close") return kit.close();
      const { tool, input } = JSON.parse(body);
      return kit.call(tool, input);
    });
    tail = work.catch(() => {});
    let answer: [number, object];
    try {
      answer = [200, { result: (await work) ?? null }];
    } catch (e) {
      answer = [400, { error: explain(e, JSON.parse(body).tool) }];
    }
    // Nothing left open, so nothing left to keep alive. The next start gets a new host.
    const over = req.url === "/close" || !kit.busy();
    if (over) rmSync(file, { force: true });
    reply(...answer);
    if (over) res.once("finish", quit);
  });
  async function quit() {
    clearTimeout(idle);
    rmSync(file, { force: true });
    await tail;
    await kit.close().catch((e) => console.error(e.message));
    process.exit();
  }
  idle = setTimeout(quit, IDLE_MS);
  for (const signal of ["SIGINT", "SIGTERM"] as const)
    process.once(signal, quit);
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  const { port } = server.address() as AddressInfo;
  writeFileSync(file, JSON.stringify({ port, token }), { mode: 0o600 });
}
