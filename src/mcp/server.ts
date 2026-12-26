import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { version } from "../core/version.ts";
import { inputSchema } from "../core/tool.ts";
import { createToolkit, explain } from "../tools/index.ts";
import { instructions } from "./instructions.ts";

const text = (value: unknown) => ({
  type: "text" as const,
  text: JSON.stringify(value),
});
/** Pictures travel as images. Everything else is one JSON text. */
function reply(result: any) {
  if (typeof result?.image !== "string") return { content: [text(result)] };
  const { image, ...rest } = result;
  return {
    content: [
      text(rest),
      { type: "image" as const, mimeType: "image/png", data: image },
    ],
  };
}
export async function serve() {
  const server = new Server(
    { name: "tea", title: "TEA · Testing Anything Everywhere", version },
    { capabilities: { tools: {} }, instructions: instructions() },
  );
  const kit = createToolkit("mcp");
  // One call at a time: two steps in one app would trip over each other.
  let tail: Promise<unknown> = Promise.resolve();
  const inTurn = <T>(fn: () => Promise<T>) => {
    const result = tail.then(fn);
    tail = result.catch(() => {});
    return result;
  };
  server.setRequestHandler(ListToolsRequestSchema, () => ({
    tools: kit.tools.map((t) => ({
      name: t.name,
      description: t.description,
      inputSchema: inputSchema(t),
      annotations: { readOnlyHint: t.reads, openWorldHint: false },
    })),
  }));
  server.setRequestHandler(CallToolRequestSchema, ({ params }) =>
    inTurn(async () => {
      try {
        return reply(await kit.call(params.name, params.arguments));
      } catch (e) {
        return {
          isError: true,
          content: [text({ error: explain(e, params.name) })],
        };
      }
    }),
  );
  const disconnect = () => {
    void inTurn(kit.close).catch((e) => console.error(e.message));
  };
  server.onclose = disconnect;
  process.stdin.once("end", disconnect);
  for (const signal of ["SIGINT", "SIGTERM"] as const)
    process.once(signal, () => void server.close());
  await server.connect(new StdioServerTransport());
}
