# Working on TEA

Read README.md for setup and docs/architecture.md for the code. For testing another app with TEA, follow skills/tea/SKILL.md.

- Keep the CLI and MCP on the same Session implementation. Keep MCP stdout strictly for protocol messages.
- Platform code goes in src/surfaces, behind the Surface interface. Sessions and tools never ask which platform they are on.
- Throw TeaError with a next step an agent can follow.
- Make new behavior discoverable in the tool description, CLI help and examples. Keep observations short. Return images only on request.
- Use disposable profiles and synthetic data. Keep .tea out of version control.
- Run npm run format, npm run check, npm test and npm run docs. Try a user-visible change in the running application. Report actual evidence and distinguish automation from participant results.
- Do not add a permanent script for each exploration. Keep a reproducible regression only when it adds meaningful coverage.
