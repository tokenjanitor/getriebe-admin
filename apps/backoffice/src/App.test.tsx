// @vitest-environment jsdom
import assert from "node:assert/strict";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, test, vi } from "vitest";
import { App } from "./App.js";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test("an administrator can inspect a listed process instance", async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          items: [
            {
              id: "problem-1",
              modelId: "order",
              versionId: "v1",
              instanceId: "instance-1",
              title: "Assignment failed",
              bpmnElementId: "review",
            },
          ],
        }),
      ),
    )
    .mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          id: "instance-1",
          status: "running",
          issues: [{ title: "Assignment failed" }],
          serviceTasks: [
            {
              id: "service-1",
              bpmnElementId: "evaluateReview",
              state: "completed",
              scopePath: [{ id: "scope:3", bpmnElementId: "reviewRound" }],
            },
          ],
        }),
      ),
    );
  vi.stubGlobal("fetch", fetch);
  render(<App />);
  assert.ok(await screen.findByText("Assignment failed"));
  fireEvent.click(
    screen.getByRole("button", { name: /view instance instance-1/i }),
  );
  assert.ok(await screen.findByText("Status: running"));
  assert.ok(
    screen.getByText("evaluateReview · completed · reviewRound (scope:3)"),
  );
  assert.equal(fetch.mock.calls[1]?.[0], "/api/v1/instances/instance-1");
});

test("a non-administrator can sign out and switch accounts", async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(new Response("{}", { status: 403 }))
    .mockResolvedValueOnce(new Response(JSON.stringify({ csrfToken: "token" })))
    .mockResolvedValueOnce(new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", fetch);
  render(<App />);
  assert.ok(await screen.findByText("Administrator access required"));
  fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
  assert.ok(await screen.findByRole("button", { name: "Sign in" }));
  assert.equal(fetch.mock.calls[2]?.[0], "/api/v1/logout");
});

test("ignores an old refresh after logout", async () => {
  let resolveOld!: (value: Response) => void;
  const old = new Promise<Response>((resolve) => {
    resolveOld = resolve;
  });
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ items: [] }))
    .mockReturnValueOnce(old)
    .mockResolvedValueOnce(Response.json({ csrfToken: "token" }))
    .mockResolvedValueOnce(new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", fetch);
  render(<App />);
  fireEvent.click(await screen.findByRole("button", { name: "Refresh" }));
  fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
  await screen.findByRole("button", { name: "Sign in" });
  await act(async () => resolveOld(Response.json({ items: [] })));
  assert.ok(screen.getByRole("button", { name: "Sign in" }));
});

test("clears the old instance detail when a session expires and another login succeeds", async () => {
  const entry = {
    id: "p",
    modelId: "m",
    versionId: "v",
    instanceId: "old",
    title: "Problem",
  };
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ items: [entry] }))
    .mockResolvedValueOnce(
      Response.json({ id: "old", status: "running", issues: [] }),
    )
    .mockResolvedValueOnce(new Response("{}", { status: 401 }))
    .mockResolvedValueOnce(Response.json({ csrfToken: "t" }))
    .mockResolvedValueOnce(Response.json({}))
    .mockResolvedValueOnce(Response.json({ items: [] }));
  vi.stubGlobal("fetch", fetch);
  render(<App />);
  fireEvent.click(
    await screen.findByRole("button", { name: "View instance old" }),
  );
  await screen.findByText("Status: running");
  fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
  await screen.findByRole("button", { name: "Sign in" });
  fireEvent.change(screen.getByLabelText("Username"), {
    target: { value: "admin" },
  });
  fireEvent.change(screen.getByLabelText("Password"), {
    target: { value: "password" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
  await screen.findByText("No open problems");
  assert.equal(screen.queryByText("Status: running"), null);
});
