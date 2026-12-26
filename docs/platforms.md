# Platforms

The same tools work on every kind of app. This page covers what differs.

**Web is the tested path. Everything else that opens an app is experimental.** [What has been verified](status.md) says how far each one got.

| App | How it's driven | Open it with |
| --- | --- | --- |
| [Web](#web) | A real browser, hidden | `url` |
| [Windows](#windows), experimental | UI Automation | `app` |
| [Android](#android), experimental | ADB, on an emulator or phone | `app` |
| [Electron and extensions](#electron-and-extensions), experimental | The app's own browser engine | `target` |
| [iOS and others](#appium-and-webdriver), experimental | Your Appium or WebDriver server | tea_device_start |
| [APIs, commands and files](#apis-commands-and-files) | Direct calls | Nothing to open |

## Web

```json
{ "url": "http://localhost:3000" }
```

TEA opens only addresses on this computer, so a test can't touch a live site by accident. Requests to any other origin are blocked too, including another port, web fonts and CDNs. The result lists them under `limits`. If your page needs an API on another port, put both behind one address with your dev server's proxy. Service workers and downloads are off.

Each run starts with an empty profile, so you are always logged out.

`emulation` gives the page a phone or tablet's size, touch input and user agent. tea_profiles finds names such as `Pixel 7`. It isn't the real device or its browser.

## Windows

Name the app in [tea.json](configuration.md). `title` is the window's title, with `*` as a wildcard.

**It opens on your real screen and can take the keyboard.** Whatever you type may land in the test app and in its recording, so leave the computer alone during a run. TEA doesn't move your mouse or use your keyboard. It won't start if a window with that title is already open, and closes only the window it opened.

- No `press`, tea_pointer or tea_scroll. A control further down is scrolled into view if the app allows it.
- Some apps give controls no name, and those can't be used.
- Password fields are never read.

## Android

You need `adb` and an emulator or a phone set aside for testing, with USB debugging allowed. Name the app in [tea.json](configuration.md).

- `Escape` is the Back button.
- The view shows where each control is, for tea_pointer when something has no name.
- Android can't list controls while the screen is moving. Take a picture instead.
- Typing supports plain English letters, digits and symbols.
- TEA stops if another app comes to the front. Finishing closes the app but keeps its data.

## Electron and extensions

Set `TEA_ELECTRON_EXE` to a test build, then start with `{"target":"electron"}`. Set `TEA_EXTENSION` to an unpacked Manifest V3 extension with a popup, then use `{"target":"extension"}`. The popup opens as a tab, so test the toolbar button by hand.

Both get a temporary profile, but the app can still reach your files and the network.

## Appium and WebDriver

For iOS, macOS and anything else with a driver, start the driver yourself and add it under `devices` in [tea.json](configuration.md). Then use tea_device_start, tea_device_tree, tea_device_click, tea_device_type, tea_device_check and tea_device_finish.

Recording, blind tests and verdicts don't cover these sessions yet.

## APIs, commands and files

Name them in [tea.json](configuration.md) and call one tool. Each returns `pass`. If an app is open at the same time, the check counts toward its verdict. That's how you prove a click really reached the database:

1. Click Save in the app.
2. Call tea_request on the API, and check the stored value.
3. Call tea_finish. Both results are in one verdict.

[chain.mjs](../scripts/chain.mjs) follows a command through an API to a file, and catches a write that was stored twice.
