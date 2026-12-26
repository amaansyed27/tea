import { createInterface } from "node:readline/promises";
import { clients } from "../setup/clients.ts";
import { installBrowser } from "../setup/browser.ts";
import { doctor as examine } from "../setup/doctor.ts";
import { apply, plan, summary } from "../setup/setup.ts";
import { source } from "../setup/skill.ts";
import type { Command } from "./args.ts";
import { print } from "./output.ts";

async function agreed() {
  if (!process.stdin.isTTY) return false;
  const rl = createInterface({ input: process.stdin, output: process.stderr });
  const answer = await rl.question("Make these changes? [y/N] ");
  rl.close();
  return /^y(es)?$/i.test(answer.trim());
}
export const setup: Command = async ({ flags }) => {
  if (flags.browser) {
    print({ installed: installBrowser() });
    if (!flags.client) return;
  }
  const changes = plan(flags.client);
  const pending = changes.some((c) => "apply" in c);
  print({ plan: summary(changes) });
  if (flags["dry-run"] || !pending) return;
  if (!flags.yes && !(await agreed())) {
    print({
      applied: false,
      next: "Nothing was changed. Run again with --yes.",
    });
    process.exitCode = 2;
    return;
  }
  const backup = apply(changes);
  print({
    applied: true,
    ...(backup && { backup }),
    next: "Restart the client, then ask it to test an app with TEA.",
  });
};
export const doctor: Command = async ({ flags }) => {
  const report = await examine(flags.client);
  console.log(JSON.stringify(report, null, 2));
  if (!report.ready) process.exitCode = 2;
};
export const config: Command = ({ args: [name] }) => {
  const known = clients().find((c) => c.name === name) ?? clients()[0];
  console.log(known.show());
};
export const skill: Command = () => console.log(source);
