# Getriebe UI

Experimental React applications and components for Getriebe. This study does not promise production suitability or compatibility between revisions.

Install Node and pnpm at the versions in `.node-version` and `package.json`, then run `pnpm install --frozen-lockfile`, `pnpm check`, and `pnpm build`. See the [backoffice guide](apps/backoffice/README.md) for starting the administrative application against a server.

Applications live in `apps/`; reusable packages belong in `packages/`. The modeler and server are separate applications.

The [HTTP client guide](packages/http-client/README.md) explains session and
worklist integration for a same-origin host application.

The [React worklist guide](packages/worklist/README.md) describes embedding,
styles and tokens. The [embedding lab](apps/worklist-lab/README.md) runs two
sample hosts against a local server.
