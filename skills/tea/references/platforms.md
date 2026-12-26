# Choosing a target

Call tea_discover when you don't know what is available. It lists what can be opened now and what each other target still needs.

| Target | Open it with | Good to know |
| --- | --- | --- |
| Web app | `url` | Only its own origin loads. Blocked sites are named in `limits`, so don't report a missing font or CDN image as a bug |
| Phone or tablet browser | `url` and `emulation` | Emulated, not a real device. Names come from tea_profiles |
| Windows app | `app` | Opens on the real screen. No key presses, pointer or scroll |
| Android app | `app` | Escape is Back. While something moves there are no controls, so use a picture and tea_pointer |
| Electron, extension | `target` | The owner sets the path in the environment |
| iOS, or anything behind Appium | tea_device_start | Its own tools: tea_device_tree, tea_device_click, tea_device_type, tea_device_check, tea_device_finish |

## Names in tea.json

Put it in the project folder. TEA reads it again on every call.

```json
{
  "apps": {
    "clock": { "platform": "android", "serial": "emulator-5554", "package": "com.google.android.deskclock" },
    "notepad": { "platform": "windows", "file": "notepad.exe", "title": "*Notepad" }
  },
  "commands": { "migrate": { "file": "node", "args": ["scripts/migrate.js"] } },
  "requests": { "health": { "url": "http://localhost:3000/health" } },
  "files": { "export": "out/export.csv" }
}
```

Only add what the person asked you to test.

## Looking closer

| Question | Tool |
| --- | --- |
| Does anything overflow or get cut off? | tea_viewport, then tea_layout |
| Is it accessible? | tea_accessibility, then use it with only the keyboard |
| Is it slow or does it stutter? | tea_performance, tea_frames |
| What happens offline? | tea_offline |
| The control has no name, or it is a canvas | tea_observe with image, then tea_pointer |
| Text that appears late | tea_check_text |
