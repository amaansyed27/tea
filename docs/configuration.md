# Configuration

A web app needs no configuration. Everything else gets a name in `tea.json`, in your project folder. A complete example is in [examples/tea.json](../examples/tea.json).

```json
{
  "apps": {
    "calculator": { "platform": "windows", "file": "calc.exe", "title": "Calculator" },
    "clock": { "platform": "android", "serial": "emulator-5554", "package": "com.google.android.deskclock" }
  },
  "commands": {
    "migrate": { "file": "node", "args": ["scripts/migrate.js"] }
  },
  "requests": {
    "health": { "url": "http://localhost:3000/health" },
    "create": { "url": "http://localhost:3000/notes", "method": "POST", "body": { "text": "Kochi" } }
  },
  "files": {
    "export": "out/export.csv"
  },
  "devices": {
    "iphone": {
      "url": "http://127.0.0.1:4723",
      "capabilities": { "platformName": "iOS", "appium:automationName": "XCUITest", "appium:deviceName": "Test iPhone" }
    }
  }
}
```

| Section | Used by | Notes |
| --- | --- | --- |
| `apps` | tea_start, tea_blind | Windows needs `file` and `title`, with `*` as a wildcard in the title. Android needs `serial` from `adb devices` and `package` |
| `commands` | tea_command | Runs exactly this, without a shell, in the folder of tea.json, for up to 30 seconds |
| `requests` | tea_request | Only addresses on this computer |
| `files` | tea_json, tea_text, tea_artifact, tea_media, tea_compare, tea_upload | Paths are relative to tea.json |
| `devices` | tea_device_start | An Appium or WebDriver server on this computer |

TEA reads the file again on every call, so nothing needs a restart. Agents can run the commands in it, so read a tea.json you didn't write before you use it, as you would the scripts in a package.json.

## Environment settings

All are optional. Set them where TEA starts, for example under `env` in your client's MCP settings.

| Setting | What it does |
| --- | --- |
| `TEA_CONFIG` | Use this file instead of tea.json in the current folder |
| `TEA_RUNS` | Keep runs here instead of `.tea/runs` |
| `TEA_URL` | The web address to open when none is given |
| `TEA_CHANNEL` | `chrome` or `msedge`. Without it, TEA uses its own download, then Chrome, then Edge |
| `TEA_ENGINE` | `chromium`, `firefox` or `webkit`. The last two need `tea setup --browser` |
| `TEA_FFMPEG`, `TEA_FFPROBE`, `TEA_ADB` | Paths to these programs when they aren't on PATH |
| `TEA_ELECTRON_EXE` | A test build of an Electron app |
| `TEA_EXTENSION` | The folder of an unpacked browser extension |
| `TEA_WINDOWS_PID` | Read a window that is already open. Add `TEA_WINDOWS_INPUT=1` to allow input, `TEA_WINDOWS_HWND` to pick one window and `TEA_WINDOWS_CHILD_PID` to include a child process |
| `TEA_HOST_DIR` | Where the command line remembers which app is open |
