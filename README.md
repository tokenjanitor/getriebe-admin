# Getriebe UI

Experimental React applications and components for Getriebe. This study does not promise production suitability or compatibility between revisions.

Install Node and pnpm at the versions in `.node-version` and `package.json`,
then run `pnpm install --frozen-lockfile`.

| Command                                 | Runs                                                                                          |
| --------------------------------------- | --------------------------------------------------------------------------------------------- |
| `pnpm dev`                              | Start the backoffice development server.                                                      |
| `pnpm dev:worklist`                     | Build the reusable packages and start the worklist lab.                                       |
| `pnpm build`                            | Type-check and build all packages and applications.                                           |
| `pnpm check`                            | Check formatting and lint rules, build, and run the full test suite.                          |
| `pnpm test`                             | Build the reusable packages and run all tests once.                                           |
| `pnpm test:watch`                       | Build packages once and watch the tests. Rebuild linked packages after changing their source. |
| `pnpm --filter @getriebe/worklist test` | Run one package's tests. The backoffice and HTTP client also have a `test` script.            |
| `pnpm typecheck`                        | Check packages and applications without bundling the applications.                            |
| `pnpm lint`                             | Check lint rules with Biome.                                                                  |
| `pnpm format`                           | Apply Biome formatting.                                                                       |

See the [backoffice guide](apps/backoffice/README.md) for connecting the
administrative application to a Getriebe server.

Applications live in `apps/`; reusable packages belong in `packages/`. The modeler and server are separate applications.

The [HTTP client guide](packages/http-client/README.md) explains session and
worklist integration for a same-origin host application.

The [React worklist guide](packages/worklist/README.md) describes embedding,
styles and tokens. The [embedding lab](apps/worklist-lab/README.md) runs two
sample hosts against a local server.
