# Getriebe Admin

Inspect open process problems and view workflow instance diagnostics as a
Getriebe administrator. Getriebe Admin consumes the server's HTTP API and
pins its published `@getriebe/http-client` dependency in the lockfile.

Use the versions in `.node-version` and `package.json`. Run
`pnpm install --frozen-lockfile`, then `pnpm check` for the local checks or
`pnpm dev` to open the application against a running server. The
[application guide](apps/backoffice/README.md) explains local API proxying.

The container serves the application at `/backoffice/` on port 8080.
Route `/api/v1` to the Effect server on the same browser origin and
preserve `/backoffice/` when forwarding to the Admin container. The
**Container image** workflow builds for Linux amd64 and arm64 and can
publish to GHCR. A versioned build accepts an exact release version.

See the [integration example](https://github.com/tokenjanitor/getriebe-integration-example)
for a complete Docker Compose setup.
