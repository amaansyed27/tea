# Recovery

Every error has `code`, `message` and `next`. Do what `next` says first. If that isn't enough:

| What you see | What to do |
| --- | --- |
| The tea_ tools are missing | Use the command line. Tell the person that `tea setup` connects this client |
| `missed`, not_found | Read the returned view. The control may have a live count in its name, or be on another screen |
| `missed`, ambiguous | Add `nth`, or `id` for Windows and Android |
| `"changed":"nothing"` | Look at a picture. Something may cover the button, or the app ignored the click. That can be the bug |
| app_gone | tea_finish keeps the evidence. If the app crashed by itself, that is a finding |
| session_open | An earlier test never finished. Call tea_finish, or `tea close` |
| Your client timed out | The step may still have happened. Call tea_observe before you repeat it |
| not_installed, not_configured | Tell the person what is needed, or fix it if it is yours to fix. `tea doctor` lists everything |

Never do these to get unstuck: close the person's own windows, invent a device or command, turn a blocked test into a pass, or repeat a payment, a send or a delete.
