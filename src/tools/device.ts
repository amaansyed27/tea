import { z } from "zod";
import { named } from "../core/config.ts";
import { TeaError } from "../core/errors.ts";
import { point, tool } from "../core/tool.ts";
import { readResponse } from "./project.ts";
const selector = {
  using: z.enum([
    "accessibility id",
    "id",
    "name",
    "class name",
    "css selector",
    "xpath",
  ]),
  value: z.string().min(1),
};
const elementKey = "element-6066-11e4-a52e-4f735466cecf";
/** Phones, tablets and browsers behind an Appium or W3C WebDriver server. */
export function deviceTools() {
  let session = "",
    name = "";
  async function send(url: string, method = "GET", body?: unknown) {
    const res = await fetch(url, {
      method,
      body: JSON.stringify(body),
      redirect: "error",
      signal: AbortSignal.timeout(45000),
      headers: { "content-type": "application/json" },
    });
    const reply = JSON.parse(await readResponse(res, 16 * 1024 * 1024));
    if (!res.ok || reply.value?.error)
      throw Error(reply.value?.error || "Driver error " + res.status);
    return reply.value;
  }
  const active = () => {
    if (!session)
      throw new TeaError(
        "no_session",
        "No device session is open",
        "Call tea_device_start with a name from devices in tea.json.",
      );
    return session;
  };
  async function find(s: { using: string; value: string }) {
    const item = await send(active() + "/element", "POST", s);
    const id = item[elementKey] ?? item.ELEMENT;
    if (!id) throw Error("No element reference");
    return active() + "/element/" + encodeURIComponent(id);
  }
  async function close() {
    if (!session) return { closed: false };
    const url = session;
    session = "";
    await send(url, "DELETE");
    return { closed: true };
  }
  return {
    close,
    open: () => !!session,
    tools: [
      tool(
        "device_start",
        "Start one trusted W3C WebDriver or Appium session for Android, iOS, desktop or browser.",
        { name: z.string() },
        async (input) => {
          if (session)
            throw new TeaError(
              "session_open",
              name + " is still open",
              "Call tea_device_finish first.",
            );
          const d = named("devices", input.name);
          const url = d.url.replace(/\/$/, "") + "/session";
          const result = await send(url, "POST", {
            capabilities: { alwaysMatch: d.capabilities, firstMatch: [{}] },
          });
          if (!result.sessionId) throw Error("Missing W3C session ID");
          session = url + "/" + encodeURIComponent(result.sessionId);
          name = input.name;
          if (d.startUrl)
            try {
              await send(session + "/url", "POST", { url: d.startUrl });
            } catch (e) {
              await close();
              throw e;
            }
          return { name, platform: result.capabilities?.platformName };
        },
      ),
      tool(
        "device_tree",
        "Read a bounded portion of the driver UI hierarchy or document source.",
        { offset: z.number().int().nonnegative().default(0) },
        async ({ offset }) => {
          const xml = await send(active() + "/source");
          return {
            name,
            total: xml.length,
            view: xml.slice(offset, offset + 6500),
          };
        },
        { reads: true },
      ),
      tool(
        "device_capture",
        "Capture the driver viewport for inspection.",
        {},
        async () => ({ image: await send(active() + "/screenshot") }),
        { reads: true },
      ),
      tool(
        "device_click",
        "Click the first matching driver element by locator.",
        selector,
        async (input) => {
          await send((await find(input)) + "/click", "POST", {});
          return { dispatched: true };
        },
      ),
      tool(
        "device_type",
        "Send text to a driver element.",
        { ...selector, text: z.string().max(2000) },
        async ({ text, ...s }) => {
          await send((await find(s)) + "/value", "POST", {
            text,
            value: [...text],
          });
          return { dispatched: true };
        },
      ),
      tool(
        "device_check",
        "Check exact text of a driver element.",
        { ...selector, expected: z.string() },
        async ({ expected, ...s }) => ({
          pass: (await send((await find(s)) + "/text")) === expected,
        }),
        { reads: true },
      ),
      tool(
        "device_gesture",
        "Send a W3C touch tap or swipe for mobile, games and canvas.",
        {
          from: point,
          to: point.optional(),
          durationMs: z.number().int().min(1).max(3000).default(300),
        },
        async ({ from, to, durationMs }) => {
          const actions = [
            { type: "pointerMove", duration: 0, ...from },
            { type: "pointerDown", button: 0 },
            ...(to
              ? [{ type: "pointerMove", duration: durationMs, ...to }]
              : []),
            { type: "pointerUp", button: 0 },
          ];
          await send(active() + "/actions", "POST", {
            actions: [
              {
                type: "pointer",
                id: "touch",
                parameters: { pointerType: "touch" },
                actions,
              },
            ],
          });
          return { dispatched: true };
        },
      ),
      tool("device_finish", "End the active WebDriver session.", {}, close),
    ],
  };
}
