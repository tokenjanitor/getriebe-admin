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

const emptyPage = () => Response.json({ items: [] });
const asOf = "2026-11-29T12:00:00.000Z";
const problem = {
  id: "problem-1",
  modelId: "order",
  versionId: "v1",
  instanceId: "instance-1",
  title: "Assignment failed",
  bpmnElementId: "review",
};
const openTask = {
  id: "task-1",
  bpmnElementId: "review",
  state: "open",
  createdAt: asOf,
  scopePath: [{ id: "scope:3", bpmnElementId: "reviewRound" }],
};
const ready = () =>
  Response.json({ asOf, activeInstances: 1, openProblems: 0, backlog: [] });

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  history.replaceState(null, "", "/");
});

function route(hash: string) {
  history.replaceState(null, "", hash);
}

test("an administrator can inspect a listed process instance even without a diagram", async () => {
  route("#/problems");
  const fetch = vi.fn(async (path: string) => {
    if (path === "/api/v1/admin/problems")
      return Response.json({ items: [problem] });
    if (path === "/api/v1/instances/instance-1")
      return Response.json({
        id: "instance-1",
        modelId: "order",
        versionId: "v1",
        status: "active",
        createdAt: asOf,
        issues: [{ title: problem.title, bpmnElementId: "review" }],
        userTasks: [openTask],
        serviceTasks: [],
      });
    assert.ok(
      path === "/api/v1/model-versions/v1/bpmn" ||
        path === "/api/v1/admin/instances/instance-1/execution",
      path,
    );
    return new Response(null, { status: 404 });
  });
  vi.stubGlobal("fetch", fetch);
  render(<App />);
  fireEvent.click(
    await screen.findByRole("link", { name: "Assignment failed" }),
  );
  assert.ok(
    await screen.findByText(
      "Diagram layout unavailable. Inspect the execution details below.",
    ),
  );
  assert.ok(screen.getByText("task-1"));
  assert.ok(screen.getByText("reviewRound (scope:3)"));
  assert.match(location.hash, /element=review/);
});

test("dashboard backlog links preserve the model version, activity, age band and reference time", async () => {
  route("#/dashboard");
  const fetch = vi.fn(async (path: string) => {
    if (path === "/api/v1/admin/problems") return emptyPage();
    if (path === "/api/v1/admin/operations")
      return Response.json({
        asOf,
        activeInstances: 2,
        openProblems: 0,
        backlog: [
          {
            modelId: "order",
            versionId: "v1",
            bpmnElementId: "review",
            name: "Document review",
            counts: { "under-hour": 0, "under-day": 2, "day-or-more": 0 },
          },
        ],
      });
    const requested = new URL(path, location.origin);
    assert.equal(requested.pathname, "/api/v1/admin/activities");
    assert.deepEqual(Object.fromEntries(requested.searchParams), {
      versionId: "v1",
      bpmnElementId: "review",
      age: "under-day",
      asOf,
    });
    return Response.json({
      items: [
        {
          ...openTask,
          instanceId: "instance-1",
          modelId: "order",
          versionId: "v1",
          kind: "user",
          openedAt: asOf,
          name: "Document review",
        },
      ],
    });
  });
  vi.stubGlobal("fetch", fetch);
  render(<App />);
  fireEvent.click(
    await screen.findByRole("link", {
      name: "Document review, 1–24 hours: 2 open",
    }),
  );
  const link = await screen.findByRole("link", { name: "Document review" });
  assert.match(link.getAttribute("href") ?? "", /execution=task-1/);
});

test("a non-administrator can sign out and switch accounts", async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(new Response(null, { status: 403 }))
    .mockResolvedValueOnce(Response.json({ csrfToken: "token" }))
    .mockResolvedValueOnce(new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", fetch);
  render(<App />);
  assert.ok(await screen.findByText("Administrator access required"));
  fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
  assert.ok(await screen.findByRole("button", { name: "Sign in" }));
  assert.equal(fetch.mock.calls[2]?.[0], "/api/v1/logout");
});

test("ignores an old dashboard refresh after logout", async () => {
  const old = Promise.withResolvers<Response>();
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(emptyPage())
    .mockResolvedValueOnce(ready())
    .mockReturnValueOnce(old.promise)
    .mockResolvedValueOnce(Response.json({ csrfToken: "token" }))
    .mockResolvedValueOnce(new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", fetch);
  render(<App />);
  await screen.findByText("Activity backlog");
  fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
  fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
  await screen.findByRole("button", { name: "Sign in" });
  await act(async () => old.resolve(ready()));
  assert.ok(screen.getByRole("button", { name: "Sign in" }));
  assert.equal(screen.queryByText("Activity backlog"), null);
});

test("renders only fresh instance data after a session expires and the next login succeeds", async () => {
  route("#/instances/instance-1");
  let detailReads = 0;
  const fetch = vi.fn(async (path: string) => {
    if (path === "/api/v1/admin/problems") return emptyPage();
    if (path === "/api/v1/login") return Response.json({});
    if (path === "/api/v1/session/csrf")
      return Response.json({ csrfToken: "token" });
    if (path === "/api/v1/instances/instance-1") {
      detailReads += 1;
      if (detailReads === 2) return new Response(null, { status: 401 });
      if (detailReads > 2) return new Response(null, { status: 404 });
      return Response.json({
        id: "instance-1",
        modelId: "order",
        versionId: "v1",
        status: "active",
        createdAt: asOf,
        issues: [{ title: "Old execution" }],
        userTasks: [],
        serviceTasks: [],
      });
    }
    return new Response(null, { status: 404 });
  });
  vi.stubGlobal("fetch", fetch);
  render(<App />);
  await screen.findByText("Old execution");
  fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
  await screen.findByRole("button", { name: "Sign in" });
  fireEvent.change(screen.getByLabelText("Username"), {
    target: { value: "admin" },
  });
  fireEvent.change(screen.getByLabelText("Password"), {
    target: { value: "password" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
  assert.ok(
    await screen.findByText(
      "Could not load the process instance. Choose Refresh to try again.",
    ),
  );
  assert.equal(screen.queryByText("Old execution"), null);
});
