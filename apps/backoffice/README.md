# Getriebe Admin

Sign in with a Getriebe administrator account. The dashboard opens on
running instances, current problems, and the age of open task executions.
Choose a backlog segment to see its matching activities. The navigation also
provides direct access to instances, activities, and problems.

An instance uses the deployed diagram of its exact model version. Select a
marked activity to see the corresponding executions and issues. The task
details remain available when a model has no diagram layout. A waiting
parallel join shows the predecessors that have arrived and the ones it still
needs. On a failed service task, inspect the attempt and confirm a retry to
start a new attempt with current inputs.

## Development and deployment

Start the Getriebe Effect server, then run `pnpm dev` from the Admin root.
The Vite development server listens on loopback and proxies `/api` to
`http://127.0.0.1:3000`. Set `GETRIEBE_API_ORIGIN` to use another local server.

`pnpm build` creates static assets under `apps/backoffice/dist`. For a deployed
build, serve those assets and route `/api` to the server under the same origin
with the server's documented session, cookie, CSRF, and trusted proxy
requirements.

## Showcase

Use the prepared _Parallel order checks_ instances in the demo environment.
For a disposable local run, start the Effect server's `demo:backoffice` script
and point Admin and the Worklist lab at its loopback address
(default `http://127.0.0.1:5190`).

1. Sign in to Admin as the demo administrator. On **Dashboard**, choose an age
   segment for **Check supporting documents** to inspect that group.
2. Open **Problems** and follow the amount-check failure. Note the instance ID.
   Inspect the attempt, choose **Retry service task**, then **Confirm retry**.
3. When the new attempt completes, select the waiting join. The amount-check
   branch has arrived and the document check is still open.
4. Sign in to Worklist as the reviewer in a separate browser session. Find
   the document-check task for the same instance, claim it, open it, and
   choose **Complete document check**.
5. Return to the instance in Admin. Refresh to see it completed.

Restart the disposable showcase server to repeat the initial scenario.
