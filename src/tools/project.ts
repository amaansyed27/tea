import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { promisify } from "node:util";
import { PNG } from "pngjs";
import { z } from "zod";
import { bytes, file, named, settings } from "../core/config.ts";
import { tool } from "../core/tool.ts";

const execute = promisify(execFile);
function png(b: Buffer) {
  if (b.length < 24 || b.readUInt32BE(16) * b.readUInt32BE(20) > 16000000)
    throw Error("Invalid or oversized PNG");
  return PNG.sync.read(b);
}
export function compare(a: Buffer, b: Buffer, threshold: number) {
  const left = png(a),
    right = png(b);
  if (left.width !== right.width || left.height !== right.height)
    return { pass: false, reason: "Different dimensions" };
  let changed = 0;
  for (let i = 0; i < left.data.length; i += 4)
    if (left.data.readUInt32BE(i) !== right.data.readUInt32BE(i)) changed++;
  const fraction = changed / (left.width * left.height);
  return { pass: fraction <= threshold, changed, fraction };
}
export async function readResponse(response: Response, limit: number) {
  const chunks: Buffer[] = [];
  let size = 0;
  if (response.body)
    for await (const chunk of response.body as any) {
      size += chunk.length;
      if (size > limit) throw Error("Response too large");
      chunks.push(Buffer.from(chunk));
    }
  return Buffer.concat(chunks).toString();
}
export function lookup(data: unknown, path: string[]) {
  let current = data;
  for (const key of path) {
    if (
      current === null ||
      typeof current !== "object" ||
      !Object.hasOwn(current, key)
    )
      return undefined;
    current = (current as Record<string, unknown>)[key];
  }
  return current;
}
const name = { name: z.string().min(1).describe("Name in tea.json") };
const match = {
  path: z.array(z.string()).default([]),
  expected: z.union([z.string(), z.number(), z.boolean(), z.null()]),
};
const threshold = z.number().min(0).max(1).default(0);
/** Everything around the app: services, commands, data and files named in tea.json. */
export const projectTools = [
  tool(
    "command",
    "Run one command named in tea.json and check its exit code and output. For a CLI, script, SDK test or diagnostic.",
    {
      ...name,
      exit: z.number().int().default(0),
      contains: z.string().optional(),
    },
    async ({ name, exit, contains }) => {
      const cmd = named("commands", name),
        start = performance.now();
      let code = 0,
        stdout = "",
        stderr = "";
      try {
        ({ stdout, stderr } = await execute(cmd.file, cmd.args, {
          cwd: settings().root,
          windowsHide: true,
          timeout: 30000,
          maxBuffer: 1048576,
          encoding: "utf8",
        }));
      } catch (e: any) {
        if (typeof e.code !== "number" || e.killed) throw e;
        code = e.code;
        stdout = e.stdout;
        stderr = e.stderr;
      }
      return {
        pass: code === exit && (!contains || stdout.includes(contains)),
        code,
        elapsedMs: Math.round(performance.now() - start),
        stdout: stdout.slice(-2000),
        stderr: stderr.slice(-1000),
      };
    },
  ),
  tool(
    "request",
    "Send one local API request named in tea.json. Check the status, one JSON field and the total time.",
    {
      ...name,
      status: z.number().int().default(200),
      json: z.object(match).optional(),
      maxMs: z.number().positive().optional(),
    },
    async ({ name, status, json, maxMs }) => {
      const req = named("requests", name);
      const start = performance.now();
      const res = await fetch(req.url, {
        method: req.method,
        body: JSON.stringify(req.body),
        headers: { "content-type": "application/json" },
        signal: AbortSignal.timeout(15000),
        redirect: "error",
      });
      const body = await readResponse(res, 2097152);
      const elapsedMs = Math.round(performance.now() - start);
      const actual = json ? lookup(JSON.parse(body), json.path) : undefined;
      return {
        pass:
          res.status === status &&
          (!json || actual === json.expected) &&
          (!maxMs || elapsedMs <= maxMs),
        status: res.status,
        elapsedMs,
        actual,
        bytes: Buffer.byteLength(body),
      };
    },
  ),
  tool(
    "json",
    "Check one value at an exact path in a JSON file named in tea.json.",
    { ...name, ...match },
    ({ name, path, expected }) => {
      const actual = lookup(JSON.parse(bytes(name).toString()), path);
      return { pass: actual === expected, found: actual !== undefined };
    },
  ),
  tool(
    "text",
    "Check a text file named in tea.json for phrases that must and must not appear.",
    {
      ...name,
      required: z.array(z.string().min(1)).min(1),
      forbidden: z.array(z.string().min(1)).default([]),
    },
    ({ name, required, forbidden }) => {
      const body = bytes(name).toString();
      const missing = required.filter((x) => !body.includes(x)),
        present = forbidden.filter((x) => body.includes(x));
      return { pass: !missing.length && !present.length, missing, present };
    },
  ),
  tool(
    "artifact",
    "Check that a file named in tea.json exists, by size and optional SHA-256.",
    {
      ...name,
      minBytes: z.number().nonnegative().default(1),
      digest: z.string().optional(),
    },
    ({ name, minBytes, digest }) => {
      const data = bytes(name),
        sha256 = createHash("sha256").update(data).digest("hex");
      return {
        pass: data.length >= minBytes && (!digest || digest === sha256),
        bytes: data.length,
        sha256,
      };
    },
  ),
  tool(
    "compare",
    "Compare two PNG files named in tea.json. threshold is the share of pixels that may differ.",
    { before: z.string(), after: z.string(), threshold },
    ({ before, after, threshold }) =>
      compare(bytes(before), bytes(after), threshold),
  ),
  tool(
    "media",
    "Check an audio or video file named in tea.json for a stream type and minimum length. Needs FFprobe.",
    {
      ...name,
      stream: z.enum(["audio", "video"]),
      minSeconds: z.number().nonnegative().default(0),
    },
    async ({ name, stream, minSeconds }) => {
      const { stdout } = await execute(
        process.env.TEA_FFPROBE || "ffprobe",
        [
          "-v",
          "error",
          "-protocol_whitelist",
          "file",
          "-of",
          "json",
          "-show_entries",
          "stream=codec_type,codec_name,width,height,sample_rate:format=duration",
          file(name),
        ],
        { timeout: 15000, windowsHide: true },
      );
      const { streams, format } = JSON.parse(stdout);
      return {
        pass:
          streams.some((s: any) => s.codec_type === stream) &&
          Number(format.duration) >= minSeconds,
        streams,
        seconds: Number(format.duration),
      };
    },
  ),
];
