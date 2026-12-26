# Command line and JavaScript

`tea` here means `npx tea-agents`. For the short name, and faster commands, run `npm install -g tea-agents`. `tea --help` lists every command.

## Test an app

```sh
tea call tea_start '{"url":"http://localhost:3000"}'
tea call tea_act '{"action":{"op":"click","role":"button","name":"Save"}}'
tea call tea_act '{"action":{"op":"visible","role":"text","name":"Saved"}}'
tea call tea_finish
```

The app stays open between commands. A small background process holds it, one per project folder. It listens only on this computer, needs a random token, and ends when the app is closed or after 45 idle minutes. `tea close` ends it at any time and still returns the result.

Every command prints JSON: `{"tool":…,"result":…}` or `{"tool":…,"error":{"code","message","next"}}`. Exceptions are `list`, `config`, `skill` and the message from `blind`, which print plain text.

| Exit code | Meaning |
| --- | --- |
| 0 | It worked, or the test passed |
| 1 | The app failed a check |
| 2 | The test couldn't be done, or nothing was checked |

**Quoting trouble?** Windows PowerShell 5 strips quotes from arguments. Pass `-` and send the JSON on stdin:

```powershell
'{"url":"http://localhost:3000"}' | npx tea-agents call tea_start -
```

## Find a tool

```sh
tea list record
tea describe tea_act
```

## In CI

`tea run case.json` and `tea flow flow.json` need no agent. Both use the exit codes above. A flow lists tool calls to make in order. After a failure it only collects evidence and cleans up. See [flow.json](../examples/flow.json).

## JavaScript

```js
import { createToolkit } from "tea-agents";

const tea = createToolkit();
try {
  await tea.call("tea_start", { url: "http://localhost:3000" });
  await tea.call("tea_run", {
    steps: [
      { op: "click", role: "button", name: "Save" },
      { op: "visible", role: "text", name: "Saved" },
    ],
  });
  console.log(await tea.call("tea_finish"));
} finally {
  await tea.close();
}
```

Install it in your project with `npm install -D tea-agents`. A toolkit holds one open app, so create one per test and wait for each call. Failed calls throw. `explain(error)` turns any of them into the same code, message and next step that agents get.
