# Testing with TEA

Every test is the same loop, whether an agent runs it over MCP or you type it in a terminal.

1. **Open** the app with tea_start.
2. **Look** at the controls it returns.
3. **Do** something with tea_act, or several known steps with tea_run.
4. **Check** the outcome.
5. **Finish** with tea_finish to get the verdict.

One app is open at a time. It stays open between calls and closes at the end, along with its throwaway profile.

## Steps

| Step | Needs | What it does |
| --- | --- | --- |
| `click` | role, name | Clicks one control |
| `fill` | role, name, value | Replaces the text in a field, or picks an option in a dropdown |
| `press` | key | Enter, Escape, Tab, Shift+Tab, Space, Backspace or an arrow key |
| `wait` | ms | Waits, for example while a reply is written |
| `reload` | | Reloads the page |
| `restart` | | Closes and reopens a Windows or Android app |
| `visible` | role, name | **Checks** that something is on the screen |
| `gone` | role, name | **Checks** that something you saw before isn't there any more |
| `value` | role, name, value | **Checks** the exact text of a field or label |

Use the role and name exactly as the view shows them. If several controls match, add `nth`, counting from 1. Windows and Android controls can also be picked by `id`.

Checks wait for the screen to catch up: up to 10 seconds on a page and 4 on Windows and Android. If the right field is there with the wrong text, the check gives up after 3 seconds.

After a step you get only the lines that changed, or `"changed":"nothing"`. Call tea_observe for the whole screen, with `image` for a picture.

## Results

| Verdict | Meaning | Exit code |
| --- | --- | --- |
| `pass` | Every check held | 0 |
| `fail` | A check didn't hold, or someone reported a `broken` finding | 1 |
| `blocked` | The test itself couldn't be done | 2 |
| `inconclusive` | Nothing was checked | 2 |

A result can also have:

- `reason`, on a single step, why its check didn't hold.
- `failures`, the checks that didn't hold.
- `findings`, the problems someone reported with tea_finding, worst first.
- `appErrors`, page errors, console errors and failed requests from the app itself.
- `missed`, how many steps couldn't be done. They changed nothing and say nothing about the app.
- `limits`, what this run can't show. An emulated phone isn't a phone.

Everything is kept in `.tea/runs`, one folder per run. `events.jsonl` has every step with its time. Pass `html` to tea_finish, or `--html` on the command line, for a `report.html` that a person can read. It is one file with the video inside, so you can send it to anyone. A video over 20 MB stays beside it. Runs are never deleted automatically.

## Recording

Set `record` on tea_start, or pass `--record`. The result has the path of an MP4 with each step written underneath.

It has no sound and shows only the app. It runs at about 5 frames a second, so don't judge animation by it, and stops after 60 minutes. tea_record_pause leaves a part out.

## Blind test

A fresh agent gets some everyday goals and the screen, and nothing else. See [blind tests](blind-test.md).

## Repeating a test

A saved case is a target and a list of steps. See [draft.json](../examples/draft.json).

```sh
npx tea-agents run examples/draft.json
```

For your own app, set `target` to `web` and add its `url`. TEA's practice pages also save the steps of each run as `case.json`, which you can run the same way. Read it first: it holds everything that was typed.

To repeat steps across screen sizes, use tea_matrix. [matrix.json](../examples/matrix.json) shows a desktop, a phone and a tablet:

```sh
npx tea-agents flow examples/matrix.json
```

## Watching a person

`npx tea-agents manual --url http://localhost:3000` opens the app and doesn't touch it. Type notes while someone uses it.

| Type | To |
| --- | --- |
| any text | Add a note with the time |
| `/shot` | Save a picture |
| `/pause`, `/resume` | Stop and continue notes, pictures and video |
| `/done` | Finish |
| `/discard` | Finish and delete everything from this session |

Ask for consent first, above all with `--record`. More in [testing with people](user-testing.md).
