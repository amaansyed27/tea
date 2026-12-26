#!/usr/bin/env node
import { parse, type Command, type Input } from "./cli/args.ts";
import { showError } from "./cli/output.ts";
import { TeaError } from "./core/errors.ts";

/** Loaded one at a time: a tool call on an open app shouldn't wait for browser code. */
const commands: Record<string, () => Promise<Command>> = {
  call: async () => (await import("./cli/live.ts")).call,
  blind: async () => (await import("./cli/live.ts")).blind,
  close: async () => (await import("./cli/live.ts")).close,
  host: async () => (await import("./cli/host.ts")).runHost,
  list: async () => (await import("./cli/tools.ts")).list,
  describe: async () => (await import("./cli/tools.ts")).describe,
  flow: async () => (await import("./cli/tools.ts")).flow,
  demo: async () => (await import("./cli/case.ts")).demo,
  run: async () => (await import("./cli/case.ts")).run,
  replay: async () => (await import("./cli/case.ts")).run,
  manual: async () => (await import("./cli/case.ts")).manual,
  setup: async () => (await import("./cli/setup.ts")).setup,
  doctor: async () => (await import("./cli/setup.ts")).doctor,
  config: async () => (await import("./cli/setup.ts")).config,
  skill: async () => (await import("./cli/setup.ts")).skill,
  mcp: async () => (await import("./mcp/server.ts")).serve,
};
async function main(input: Input) {
  const { command, flags } = input;
  if (flags.help || !command) {
    console.log((await import("./cli/help.ts")).help);
    return;
  }
  if (!Object.hasOwn(commands, command))
    throw new TeaError(
      "invalid_input",
      "There is no command called " + command,
      "Use one of " + Object.keys(commands).join(", ") + ", or tea --help.",
    );
  if (flags.dir) process.chdir(flags.dir);
  await (
    await commands[command]()
  )(input);
}
try {
  await main(parse());
} catch (e) {
  showError(e);
}
