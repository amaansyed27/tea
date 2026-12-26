# What has been verified

The table below is from one Windows 11 laptop with Node 26 and version 0.1.0 of the code. The [automated tests](../.github/workflows/check.yml), which cover web pages, MCP, the command line and setup, also passed on GitHub's Linux and Windows machines with Node 24. There is no macOS result yet, and the [release workflow](../.github/workflows/release.yml) has never run.

The code was restructured on 25 December 2026. The table says what has run since then.

| Area | After the restructure | Before it |
| --- | --- | --- |
| Web pages: steps, checks, layout, accessibility, blocked sites | Yes | Yes |
| MCP over stdio, including errors and server instructions | Yes | Yes |
| Command line, and an app kept open between commands | Yes | Yes |
| Recording web pages with captions | Yes | Yes |
| Installing from npm: `npx`, setup, doctor, a test, and a real MCP client started from the settings it wrote | Yes, from a registry on the same laptop with an empty home folder. It has not been installed from npm itself | New |
| Blind test over the command line | Yes, automated test and one [fresh agent](blind-test.md#blind-test-or-normal-test) | Yes, three agents on a private desktop app |
| Phone and tablet emulation | Yes | Yes |
| API, command, file, text and image checks | Yes | Yes. Audio with FFprobe too |
| Setup for Claude Code, Codex and Cursor | Yes, in a test folder only. Not yet with a real client | New |
| Windows: view, fill, click, checks, clear errors | Yes, on a small test window. Picking the nth match in a check was changed after that | Calculator opened, added 3 + 4 and closed |
| Windows: opening an app by name, restart | **No** | Opening, yes |
| Android | **No.** Only the parsing has tests | Settings on an API 36 emulator, before app sessions existed |
| Watching a person with `manual` | **No** | Scripted input only, never a real participant |
| Extension, WebDriver through ChromeDriver | **No** | Yes |
| Firefox, WebKit, Electron, Appium, iOS, real phones | **No** | No |

## Can an agent use it without help?

Two fresh agents got the skill, a small expense app and the command line, and nothing else. The app had four planted bugs. The agents ran one after the other.

| | First | Second, after fixes |
| --- | --- | --- |
| Edits say “saved” but are lost | Found | Found |
| Adding an empty expense crashes silently | Found | Found |
| Deleting in a filtered list removes the wrong item | Missed | Found |
| “1,200” is saved as 1 | Missed | Found |
| Took the blocked web font for a bug | No | No |
| TEA calls that were rejected | 2 | 0 |

Both also found real problems that weren't planted, such as negative amounts. The second result isn't independent. After the first run the skill got a list of things to try, including filtered lists and amounts typed like “1,200”, and the app was the same. It shows the skill can carry that advice, not that agents find every bug.

Their complaints led to dropdown support, the `gone` check, reasons on failed checks, pictures that match their finding, and changed cells shown with their row. The last few of these have automated tests but no third agent.

## How much does an agent have to read?

Ten ordinary steps on a page with twelve rows sent 7,572 characters. Sending the whole screen each time would have been 32,999. One page and one run, so take it as a rough size.

## Known limits

- One app and one device session can be open at a time. A run allows 300 steps, and 12 per call.
- Windows apps can take the keyboard while they open or fill a field. In one check, what the person was typing landed in the test window.
- Many Windows apps leave controls without names. Those can't be used.
- The Android emulator crashed repeatedly on this laptop, so no long Android run has finished yet.
- Video is about 5 frames a second and has no sound. It can't be used to judge animation.
- Nothing stops an agent with shell access from reading your code during a blind test. Check its transcript if the result matters.
- TEA is not a sandbox. The app under test can really write files and call services.
