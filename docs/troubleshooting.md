# Troubleshooting

Start here. It checks everything and says how to fix what's missing:

```sh
npx tea-agents doctor
npx tea-agents doctor --client codex
```

| Problem | Fix |
| --- | --- |
| My agent has no TEA tools | Run `npx tea-agents setup`, then restart the client completely |
| They were there and now they're gone | Run `npx tea-agents setup` again. If you run TEA from a checkout, you may have moved the folder or updated Node |
| “Nothing is running at…” | Start your app's dev server first, and check the port |
| “…is not on this computer” | TEA only opens local builds. Run the app locally |
| The page looks broken or has no data | It probably loads from another origin. Look at `limits` in the result, and see [web](platforms.md#web) |
| A name is on the screen but the step is missed | Use the name from the view, not from the picture. It can include a count, such as “Inbox, 3” |
| “…is already open” | Your own copy of that Windows app is open. Close it first |
| An Android app is “not in front” | Something covered it, such as a permission dialog from the system. Deal with it on the device |
| No video | Install FFmpeg. If encoding failed, the frames are still in the run's folder |
| The verdict is `inconclusive` | Nothing was checked. Add a `visible` or `value` step |
| Codex says a call timed out | It allows 60 seconds by default. Setup raises it to 300 with `tool_timeout_sec`. For tea_matrix, use fewer profiles at a time |
| The command line says no app is open, but it is | Run it in the same project folder, or pass `--dir` |

Still stuck? Look at the last lines of `events.jsonl` in the run's folder. It shows every step TEA took.
