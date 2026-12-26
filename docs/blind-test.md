# Blind tests

The agent that built your app can't tell you whether a stranger would manage. It knows which button to press and what it should do. A blind test gives your app to a fresh agent that knows only what it wants to get done.

## Run one

Ask your agent:

> Run a blind test on localhost:3000. The goals are to save a note, and to find it again the next day.

It opens the app, starts a fresh agent, repeats what that agent reports, and gives you the report.

If your client can't start a second agent, do it by hand:

```sh
npx tea-agents blind --url http://localhost:3000 --goal "Save a note" --goal "Find it again the next day"
```

Paste the message it prints into a new agent session, unchanged. When that agent is done:

```sh
npx tea-agents close
```

It can also open Windows and Android apps (experimental) named in [tea.json](configuration.md), with `--app` in place of `--url`.

## What the tester can do

| It can | It can't |
| --- | --- |
| See the screen, and the names of its controls | See the code, the page source, errors or network requests through TEA |
| Click, type, scroll, and leave and come back | Open another app or finish the test |
| Report a problem, or withdraw one | Change your goals |

A shell can still read files, and TEA can't stop that. For a result that matters, use a session without access to your code, or read what the agent did.

## What you get

`report.html`, one file with the video inside. The worst problem is at the top. Click a problem and the video jumps to it. Your agent gets the same as JSON, with a picture for each problem.

The verdict is `fail` if the tester reported something as broken, and otherwise `inconclusive`, because one agent having no trouble proves little.

## Write goals like a person

| Instead of | Write |
| --- | --- |
| Use the Split button | Split a bill with two friends |
| Test that edits are saved | You wrote down the wrong price. Correct it |
| Check persistence | Come back the next day and check that your list is right |

Don't name buttons or screens, and don't hint at a bug you suspect. Two to four goals are enough. One should be to come back later, because that is where lost data shows.

## Blind test or normal test?

They find different things. We hid four bugs in a [practice app](../examples/khata) and tried both, one run each:

| Hidden bug | Blind test | Agent asked to test it |
| --- | --- | --- |
| Edits say “Changes saved” but are lost | Found | Found |
| Deleting in a filtered list removes the wrong item | Not reached | Found |
| “1,200” is saved as 1 | Not reached | Found |
| Adding an empty expense shows no message | Not reached | Found |
| Also reported | No undo after Delete, no way to cancel an edit | Negative amounts, long names, phone layout |

The blind tester never went near three of them: it typed 1200 without the comma and never used a filter. Many real users wouldn't either. Use a blind test to learn whether people can get their thing done, and a normal test to hunt for bugs.

This is a small comparison, not a benchmark. We knew the bugs when we wrote the goals. The other agent used an earlier copy of the app, and TEA's skill already told it to try filtered lists and amounts such as “1,200”.

Try it with your own agent. From a checkout of TEA:

```sh
node examples/khata/server.js
```

Then ask for a blind test on localhost:4173, or for a normal one.

## What it can't tell you

- **It isn't user research.** An agent reads every word and doesn't get bored, embarrassed or impatient. If it struggles, people probably will. If it doesn't, you've learned little. See [testing with people](user-testing.md).
- **Some findings will be wrong.** Repeat each one before you fix it.
- **Two agents find different things.** For something important, run it two or three times, one after the other.
