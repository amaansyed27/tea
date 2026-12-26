import { z } from "zod";
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { TeaError, firstLine } from "./errors.ts";

const LOOPBACK = ["localhost", "127.0.0.1", "[::1]"];
export const local = z.string().refine((s) => {
  if (!URL.canParse(s)) return false;
  const u = new URL(s);
  return (
    ["http:", "https:"].includes(u.protocol) &&
    LOOPBACK.includes(u.hostname) &&
    !u.username &&
    !u.password
  );
}, "Expected an http(s) address on this computer, such as http://localhost:3000");

const app = z.discriminatedUnion("platform", [
  z.object({
    platform: z.literal("windows"),
    file: z.string().min(1),
    args: z.array(z.string()).default([]),
    title: z.string().min(1),
  }),
  z.object({
    platform: z.literal("android"),
    serial: z.string().min(1),
    package: z.string().regex(/^[a-zA-Z][\w]*(\.[\w]+)+$/),
  }),
]);
export type App = z.infer<typeof app>;
export type WindowsApp = Extract<App, { platform: "windows" }>;
export type AndroidApp = Extract<App, { platform: "android" }>;
const config = z.strictObject({
  $schema: z.string().optional(),
  apps: z.record(z.string(), app).default({}),
  commands: z
    .record(
      z.string(),
      z.object({ file: z.string(), args: z.array(z.string()).default([]) }),
    )
    .default({}),
  requests: z
    .record(
      z.string(),
      z.object({
        url: local,
        method: z
          .enum(["GET", "POST", "PUT", "PATCH", "DELETE"])
          .default("GET"),
        body: z.unknown().optional(),
      }),
    )
    .default({}),
  files: z.record(z.string(), z.string()).default({}),
  devices: z
    .record(
      z.string(),
      z.object({
        url: local,
        startUrl: local.optional(),
        capabilities: z.record(z.string(), z.unknown()),
      }),
    )
    .default({}),
});
export type Kind = "apps" | "commands" | "requests" | "files" | "devices";

/** Where named targets live: TEA_CONFIG, or tea.json in the project. */
export function configPath() {
  const path = resolve(process.env.TEA_CONFIG || "tea.json");
  return { path, found: existsSync(path) };
}
/** Read fresh every time, so an edit counts without a restart. */
export function settings() {
  const { path, found } = configPath();
  if (!found && process.env.TEA_CONFIG)
    throw new TeaError(
      "not_configured",
      "TEA_CONFIG points to a missing file: " + path,
      "Correct TEA_CONFIG or remove it to use tea.json in the project.",
    );
  try {
    return {
      ...config.parse(found ? JSON.parse(readFileSync(path, "utf8")) : {}),
      root: found ? dirname(path) : process.cwd(),
    };
  } catch (e) {
    const why =
      e instanceof z.ZodError
        ? e.issues.map((i) => i.path.join(".") + ": " + i.message).join("; ")
        : firstLine(e);
    throw new TeaError(
      "not_configured",
      path + " is not valid: " + why,
      "Fix the file. TEA reads it again on every call.",
    );
  }
}
export function named<K extends Kind>(kind: K, name: string) {
  const map = settings()[kind];
  if (Object.hasOwn(map, name))
    return map[name] as ReturnType<typeof settings>[K][string];
  const known = Object.keys(map);
  throw new TeaError(
    "not_configured",
    `No "${name}" under ${kind}. ` +
      (known.length ? "Known: " + known.join(", ") + "." : "None are set."),
    `Add it under ${kind} in ${configPath().path}. No restart is needed.`,
  );
}
export function file(name: string) {
  return resolve(settings().root, named("files", name));
}
export function bytes(name: string) {
  const path = file(name);
  if (!existsSync(path))
    throw new TeaError(
      "not_found",
      path + " does not exist",
      "Check the path.",
    );
  if (statSync(path).size > 32 * 1024 * 1024)
    throw new TeaError("not_supported", "File exceeds 32 MiB");
  return readFileSync(path);
}
export function webURL(given?: string) {
  const url = given ?? process.env.TEA_URL;
  if (!url)
    throw new TeaError(
      "not_configured",
      "No address to open",
      'Start the app, then pass its address, for example {"url":"http://localhost:3000"}.',
    );
  if (!local.safeParse(url).success)
    throw new TeaError(
      "not_allowed",
      url + " is not on this computer",
      "TEA only opens local builds, so a test can't touch a live site. Run the app locally and pass its localhost address.",
    );
  return new URL(url);
}
