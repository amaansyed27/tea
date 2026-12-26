# How TEA works

```mermaid
flowchart LR
  MCP[mcp/] --> Tools[tools/]
  CLI[cli/] --> Tools
  JS[index.ts] --> Tools
  Tools --> Session[core/session.ts]
  Session --> Surface{{Surface}}
  Surface --> Web[web] & Windows[windows] & Android[android] & More[electron, extension]
```

| Folder | Holds |
| --- | --- |
| `src/core` | A session from open to verdict: steps, checks, log, recording, report, errors and tea.json. Knows nothing about MCP or the command line |
| `src/surfaces` | One adapter per platform. The only code that knows how to drive an app |
| `src/tools` | What agents can call. Each file is one family, and `index.ts` is the registry |
| `src/mcp` | Serves the registry over stdio, one call at a time |
| `src/cli` | One file per group of commands. `host.ts` keeps an app open between them |
| `src/setup` | Connects clients, installs the skill, runs doctor |
| `helpers` | The PowerShell process that talks to Windows UI Automation |
| `fixtures` | The practice page |
| `skills/tea` | The guidance agents read |

## Rules that keep it honest

- **One implementation.** The command line, MCP and JavaScript call the same tools, which use the same session.
- **A sent action is never a pass.** Only a check or a `broken` finding changes the verdict. Any tool that returns `pass` counts toward the open run.
- **A miss isn't a failure.** If a step can't be done, that says something about the test. The run is blocked only if nothing is verified after it.
- **Results carry their limits.** Each adapter says what it can't prove.
- **Errors have a next step.** Throw `TeaError(code, message, next)`. MCP and the command line print it the same way.
- **Few tokens.** Steps return changes, pictures come only on request, and a test keeps the tool list under 26,000 characters.

## Add a platform

1. Write `src/surfaces/yours.ts` with a function that opens the app and returns a [`Surface`](../src/core/surface.ts). It needs `view`, `act`, `read`, `shot`, `camera` and `close`. `pointer` and `scroll` are optional.
2. Add it to the list in `src/surfaces/index.ts`.
3. Say what it needs in `src/tools/discover.ts`, and add it to [platforms](platforms.md) and the [skill](../skills/tea/references/platforms.md).

Recording, blind tests, checks and reports then work without changes. If the app is a web page underneath, `pageSurface` in `src/surfaces/page.ts` does most of the work.

## Add a tool

Add it to the family it belongs to in `src/tools`. Write the description for an agent that has never seen TEA: what it does, when to use it, and what it returns. Mark it `reads` if it can't change anything. Then run `npm run docs`.

First check that an existing tool can't do it. Every tool is paid for in every conversation.
