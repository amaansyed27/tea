# TEA · Testing Anything Everywhere

**Your agent says it works. TEA makes it prove it.**

TEA lets a coding agent open your app, use it the way a person would, and come back with evidence: a verdict, what broke, and a video of it happening. It works on web apps, APIs, commands and files. Windows, Android, Electron and browser extensions are [experimental](docs/status.md).

![A page says Saved, then loses the note after a reload. TEA reports a failure.](docs/broken-save.gif)

_The page says “Saved”. Reload it and the note is gone. TEA checks what survived, not what the page claims._

## Start

You need Node 22.18 or newer and Chrome or Edge.

```sh
npx tea-agents setup
```

It connects Claude Code, Codex, Cursor and Gemini CLI, whichever you have. It shows what will change, asks first and keeps a backup. Any other MCP client works with the output of `npx tea-agents config`.

Restart your client, start your app, and ask:

> Test the signup flow on localhost:3000 with TEA. Record it, and show me what broke.

## Blind test

The agent that wrote your app knows where everything is. So give it to one that has never seen it:

> Run a blind test on localhost:3000. The goals are to save a note, and to find it again the next day.

A fresh agent gets your goals and the screen, not the code. It clicks around like a new user and reports what broke, confused it or slowed it down. You get one file to open or send. Click a problem and the video jumps to it.

![A blind test report. On the left, a video of the app. On the right, three problems, the worst first: a corrected price goes back to the old one after reopening.](docs/blind-test.png)

_A real run on our [practice app](examples/khata), which said “Changes saved” and then lost the change. The agent reopened the app and noticed._

It found one of the four bugs we had hidden. The other three weren't on its way, and an agent asked to test the app found those too. [When to use which, and what it can't tell you](docs/blind-test.md).

## What you can ask for

| Ask your agent to | What you get |
| --- | --- |
| Check its own change before saying it's done | A pass or fail, with proof that the data survived a reload |
| Run a blind test | What a newcomer struggles with, on video |
| Try it on a phone, a tablet and a desktop | One result per screen size |
| Look for layout and accessibility problems | What is cut off or off screen, and axe results |
| Check a Windows or Android app (experimental) | The same steps and video, on the real app |
| Check an API, a command or an exported file | Whether the result is right, not only that the button worked |
| Repeat a test in CI | An exit code, with no agent needed |

## Made for agents

- **It says what changed.** After a step the agent gets the lines that changed, not the whole screen again. If nothing changed, it says so.
- **Errors say what to do next.** Every one has a code, a message and a next step.
- **It won't call a guess a pass.** With nothing checked, the verdict is _inconclusive_. Every result lists what the run can't show.
- **It stays out of your way.** Web tests run hidden in a throwaway profile. Only addresses on your own computer open.
- **It's small.** 43 tools in about 22,000 characters, over MCP, the command line and JavaScript.

## Docs

| | |
| --- | --- |
| [Getting started](docs/getting-started.md) | Install it and run a first test |
| [Testing with TEA](docs/testing.md) | Steps, checks, results and recordings |
| [Blind tests](docs/blind-test.md) | Let an agent that has never seen your app try it |
| [Platforms](docs/platforms.md) | Web, Windows, Android, Electron, extensions, Appium, APIs and files |
| [Configuration](docs/configuration.md) | tea.json and environment settings |
| [Command line and JavaScript](docs/cli.md) | Every command, and TEA in your own code |
| [Tools](docs/tools.md) | All tools, generated from the code |
| [Troubleshooting](docs/troubleshooting.md) | When something doesn't work |
| [How TEA works](docs/architecture.md) | The code, and how to add a platform |
| [What has been verified](docs/status.md) | What was run, where, and what wasn't |

Agents get the same guidance from the [skill](skills/tea/SKILL.md). To change TEA, read [contributing](CONTRIBUTING.md).

## Safety

Use made-up data and a backend you can reset. TEA uses your app for real, so it can really write, send and delete. Recordings and logs stay on your computer in `.tea/runs`, and may show whatever was on the screen. TEA is not a sandbox.

[MIT](LICENSE)
