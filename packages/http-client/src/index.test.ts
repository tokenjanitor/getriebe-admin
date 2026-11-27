import assert from "node:assert/strict";
import { test, vi } from "vitest";
import { createGetriebeClient, GetriebeError } from "./index.js";

const sample = {
  id: "task/1",
  instanceId: "instance",
  modelId: "model",
  versionId: "version",
  bpmnElementId: "review",
  state: "open",
  createdAt: "2026-01-01T00:00:00Z",
  actions: ["claim"],
};

test("uses session-bound CSRF tokens and encodes task IDs", async () => {
  const send = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ csrfToken: "anonymous" }))
    .mockResolvedValueOnce(Response.json({}))
    .mockResolvedValueOnce(Response.json({ csrfToken: "authenticated" }))
    .mockResolvedValueOnce(Response.json(sample));
  const client = createGetriebeClient({ fetch: send });
  await client.login("reviewer", "secret");
  await client.claim("task/1");
  assert.equal(send.mock.calls[1]?.[0], "/api/v1/login");
  assert.equal(
    new Headers(send.mock.calls[1]?.[1]?.headers).get("X-CSRF-Token"),
    "anonymous",
  );
  assert.equal(
    new Headers(send.mock.calls[3]?.[1]?.headers).get("X-CSRF-Token"),
    "authenticated",
  );
  assert.equal(send.mock.calls[3]?.[0], "/api/v1/tasks/task%2F1/claim");
  assert.equal(send.mock.calls[3]?.[1]?.credentials, "same-origin");
});

test("passes page filters and validates the server response", async () => {
  const send = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(
      Response.json({ items: [sample], nextCursor: "next" }),
    )
    .mockResolvedValueOnce(Response.json({ items: [{}] }));
  const client = createGetriebeClient({ fetch: send });
  assert.equal(
    (await client.worklist({ cursor: "a/b", limit: 10 })).nextCursor,
    "next",
  );
  assert.equal(
    send.mock.calls[0]?.[0],
    "/api/v1/worklist?cursor=a%2Fb&limit=10",
  );
  await assert.rejects(
    client.worklist(),
    (error: unknown) =>
      error instanceof GetriebeError && error.kind === "invalid-response",
  );
});

test.each([
  [401, "unauthenticated"],
  [403, "forbidden"],
  [409, "conflict"],
  [500, "http"],
] as const)("classifies HTTP %i as %s", async (status, kind) => {
  const send = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ type: "urn:problem" }, { status }));
  const client = createGetriebeClient({ fetch: send });
  await assert.rejects(
    client.worklist(),
    (error: unknown) =>
      error instanceof GetriebeError &&
      error.kind === kind &&
      error.problemType === "urn:problem",
  );
});

test("rejects non-local API paths", () => {
  assert.throws(
    () => createGetriebeClient({ apiPath: "https://example.com/api" }),
    TypeError,
  );
  assert.throws(
    () => createGetriebeClient({ apiPath: "//example.com/api" }),
    TypeError,
  );
});
