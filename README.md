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

## Container image

Build and run the browser applications locally:

```sh
docker build -t getriebe-ui .
docker run --rm -p 127.0.0.1:8080:8080 getriebe-ui
```

The image serves the backoffice at `/backoffice/` and the worklist embedding
lab at `/worklist/` on port 8080. For a connected deployment, forward these
paths to the UI with their prefixes intact and route `/api/v1` to the Effect
server through the same browser origin.

The **Container image** GitHub Actions workflow checks the `linux/amd64`
Docker build on each push to `main`. A manual run builds both `linux/amd64`
and `linux/arm64` and exports an OCI archive. To publish to GHCR, run the
workflow on `main` with `publish` enabled. The run summary reports the image
digest for deployment.

## Getriebe development packages

The workspace resolves `@getriebe` development packages through the configured
Google Artifact Registry. Authenticate with `npm run registry:auth` after setting
up Google Application Default Credentials. The helper writes short-lived
credentials to the user's npm configuration. Run it again when they expire.
