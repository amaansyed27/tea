import { TeaError } from "../core/errors.ts";
import { command, direct, spell } from "../core/command.ts";
import { payload, type Command } from "./args.ts";
import { findHost, openHost } from "./host.ts";
import { print, show, showError } from "./output.ts";

/** These open something that has to outlive the command that asked for it. */
const OPENS = ["tea_start", "tea_blind", "tea_device_start"];

export const call: Command = async ({ args: [name, json] }) => {
  if (!name)
    throw new TeaError(
      "invalid_input",
      "Which tool?",
      "Find one with tea list.",
    );
  const tool = name.startsWith("tea_") ? name : "tea_" + name;
  try {
    const input = payload(json);
    const host = OPENS.includes(tool) ? await openHost() : await findHost();
    // Nothing open: tools such as tea_request work on their own.
    if (host) {
      const result = await host.call(tool, input);
      if (OPENS.includes(tool) && command() !== direct())
        result.next = `For the calls that follow use ${direct()} call TOOL 'JSON'. It skips npx, which takes seconds.`;
      show(tool, result);
    } else await (await import("./tools.ts")).callOnce(tool, input);
  } catch (e) {
    showError(e, tool);
  }
};
export const close: Command = async () => {
  const host = await findHost();
  if (!host) return print({ closed: false, message: "Nothing is open" });
  const result = await host.close();
  if (result) show("tea_finish", result);
  else print({ closed: true });
};
export const blind: Command = async ({ flags }) => {
  if (!flags.goal?.length)
    throw new TeaError(
      "invalid_input",
      "A blind test needs a goal",
      'Use tea blind --url URL --goal "What the person wants to get done".',
    );
  const host = await openHost();
  const { brief, recording } = await host.call("tea_blind", {
    target: flags.target,
    url: flags.url,
    app: flags.app,
    goals: flags.goal,
    ...(flags.minutes && { minutes: Number(flags.minutes) }),
  });
  console.log(brief);
  console.error(
    spell(
      `\nGive the text above to a fresh agent, unchanged. Recording is ${recording ? "on" : "off: install FFmpeg"}.\nWhen it is done, run: tea close`,
    ),
  );
};
