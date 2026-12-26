# Contributing

Use Node 22.18 or newer. Run `npm ci` from the checkout, then `npm run tea -- doctor`. In a checkout, `npm run tea --` does what `npx tea-agents` does elsewhere, and `npm run setup` connects your agent to the checkout. The code is explained in [how TEA works](docs/architecture.md).

1. Pick a small user journey with a clear outcome. Reproduce it first.
2. Keep behavior shared between the CLI and MCP. Add a fixture only when existing coverage cannot demonstrate the change.
3. Run `npm run check`, `npm test` and the affected workflow. Include the expected result, observed result and platform in your change description.
4. Update the help text, agent skill and docs for public changes, and run `npm run docs` to regenerate the tool list. Keep local reports, identifying information and temporary browser profiles out of commits.

Run `npm run format` before you commit. Contributions use the [MIT license](LICENSE).

## Releasing

1. Set the same version in `package.json` and `server.json`. A test checks that they match.
2. Push a tag such as `v0.2.0`. The [release workflow](.github/workflows/release.yml) tests that version and publishes it to npm and the MCP registry, without stored tokens.

The first release is different, because npm only trusts a workflow for a package that exists:

1. Run `npm login`, then `npm publish` from a clean checkout.
2. In the package's settings on npmjs.com, add this repository and `release.yml` as its trusted publisher.
3. Push the tag for the same version. The workflow sees that npm has it and only adds the MCP registry.
