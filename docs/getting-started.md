# Getting started

## 1. Install

You need [Node](https://nodejs.org) 22.18 or newer, and Chrome or Edge. [FFmpeg](https://ffmpeg.org) is only needed for recordings.

```sh
npx tea-agents doctor
```

`doctor` shows what works on your computer and how to fix the rest. No Chrome or Edge? Run `npx tea-agents setup --browser` to download a browser just for TEA.

## 2. See it catch something

```sh
npx tea-agents demo
npx tea-agents demo --variant broken
```

Both pages say “Saved”. The first keeps the note after a reload and passes. The second loses it and fails. Add `--record` for a video.

## 3. Connect your agent

```sh
npx tea-agents setup --dry-run
npx tea-agents setup
```

| Client | MCP settings | Skill |
| --- | --- | --- |
| Claude Code | `~/.claude.json` | `~/.claude/skills/tea` |
| Codex | `~/.codex/config.toml` | `~/.agents/skills/tea` |
| Cursor | `~/.cursor/mcp.json` | `~/.cursor/skills/tea` |
| Gemini CLI | `~/.gemini/settings.json` | `~/.agents/skills/tea` |

Setup adds one entry and leaves the rest alone. It saves the old files in `~/.tea/backups`. If it can't edit a file safely, for example because it has comments, it leaves the file as it is and prints what to paste. Choose one client with `--client codex`.

Setup ties the client to the version you ran, so TEA never changes by itself. To update, run `npx tea-agents@latest setup` again.

To undo it, delete the `tea` entry and the `tea` skill folder.

For another client, `npx tea-agents config` prints JSON and `npx tea-agents config codex` prints TOML. The skill works with any client that reads agent skills. `npx tea-agents skill` prints where it is.

## 4. Test your app

Start your app as usual, then ask your agent something like:

> Use TEA to check that a new project is still there after a reload. The app is on localhost:5173. Record it.

You get a verdict, the checks behind it, any problems found, and the path of the video.

Next: [testing with TEA](testing.md), or [Windows and Android apps](platforms.md).
