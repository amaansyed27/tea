export const help = `TEA · Testing Anything Everywhere

Use an app and prove what happened. Every command prints JSON.

Test an app
  tea call tea_start '{"url":"http://localhost:3000"}'   Open it and list its controls
  tea call tea_act '{"action":{"op":"click","role":"button","name":"Save"}}'
  tea call tea_finish                                    Close it and get the verdict
  tea blind --url URL --goal "Save a note and find it"   Prepare a test with a fresh agent
  tea close                                              End whatever is still open

Find a tool
  tea list [words]          Tools and what they do
  tea describe TOOL         Its JSON schema

Set up
  tea doctor [--client C]   What works, and how to fix the rest
  tea setup [--client C]    Connect Claude Code, Codex, Cursor or Gemini CLI
            --dry-run       Only show what would change
            --yes           Make the changes
            --browser       Download a browser, if there is no Chrome or Edge
  tea config [codex]        Print MCP settings for any other client
  tea skill                 Print where the agent skill is
  tea mcp                   Serve MCP over stdio

Repeat a test
  tea flow FILE             Run several tools from a JSON file
  tea run FILE              Run a saved case, also as replay
  tea manual --url URL      Watch a person, with /shot /pause /resume /done /discard
  tea demo                  Practice page. Add --variant broken for one that loses data

Options
  --record                  Save an MP4 with each step captioned
  --headed                  Show the browser window
  --html                    Also write a timeline a person can read
  --screenshots             Save a picture at each step of a case
  --emulation "Pixel 7"     Emulate a phone or tablet
  --dir PATH                Work in another folder
  TOOL -                    Read the JSON arguments from stdin

Exit codes: 0 passed, 1 the app failed a check, 2 the test could not be done.
Names of Windows and Android apps, commands, requests and files go in tea.json.`;
