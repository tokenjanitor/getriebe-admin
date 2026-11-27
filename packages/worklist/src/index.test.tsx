// @vitest-environment jsdom
import assert from "node:assert/strict";
import {
  type GetriebeClient,
  GetriebeError,
  type TaskSummary,
} from "@getriebe/http-client";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, test, vi } from "vitest";
import { Worklist } from "./index.js";

const available: TaskSummary = {
  id: "one",
  instanceId: "i1",
  modelId: "orders",
  versionId: "v1",
  bpmnElementId: "Review",
  state: "open",
  createdAt: "2026-01-01",
  actions: ["claim"],
};
const assigned: TaskSummary = {
  ...available,
  id: "two",
  bpmnElementId: "Approval",
  assignee: { id: "u" },
  actions: ["release"],
};
function client(): GetriebeClient {
  return {
    login: vi.fn(),
    logout: vi.fn(),
    worklist: vi.fn().mockResolvedValue({ items: [] }),
    claim: vi.fn().mockResolvedValue(assigned),
    release: vi.fn().mockResolvedValue(available),
  };
}
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

test("loads more, filters loaded tasks and hands an opened task to the host", async () => {
  const api = client();
  vi.mocked(api.worklist)
    .mockResolvedValueOnce({ items: [available], nextCursor: "next" })
    .mockResolvedValueOnce({ items: [assigned] });
  const opened = vi.fn();
  render(
    <Worklist
      client={api}
      onOpenTask={opened}
      onSessionExpired={vi.fn()}
      refreshIntervalMs={0}
    />,
  );
  await screen.findByText("Review");
  fireEvent.click(screen.getByRole("button", { name: "Load more" }));
  await screen.findByText("Approval");
  fireEvent.change(screen.getByRole("combobox", { name: "Show tasks" }), {
    target: { value: "assigned" },
  });
  assert.equal(screen.queryByText("Review"), null);
  fireEvent.click(screen.getByRole("button", { name: "Open" }));
  assert.equal(opened.mock.calls[0]?.[0], assigned);
  assert.deepEqual(vi.mocked(api.worklist).mock.calls[1]?.[0], {
    limit: 25,
    cursor: "next",
  });
});

test("reports a competing action and refreshes the server state", async () => {
  const api = client();
  vi.mocked(api.worklist)
    .mockResolvedValueOnce({ items: [available] })
    .mockResolvedValueOnce({ items: [assigned] });
  vi.mocked(api.claim).mockRejectedValueOnce(
    new GetriebeError("conflict", "conflict", 409),
  );
  render(
    <Worklist
      client={api}
      onOpenTask={vi.fn()}
      onSessionExpired={vi.fn()}
      refreshIntervalMs={0}
    />,
  );
  fireEvent.click(await screen.findByRole("button", { name: "Claim" }));
  assert.ok(await screen.findByRole("alert"));
  await screen.findByText("Approval");
  assert.ok(screen.getByRole("button", { name: "Release" }));
  await waitFor(() =>
    assert.equal(
      document.activeElement ===
        screen.getByRole("button", { name: "Refresh" }),
      true,
    ),
  );
});

test("notifies the host once when the session expires", async () => {
  const api = client();
  vi.mocked(api.worklist).mockRejectedValue(
    new GetriebeError("unauthenticated", "expired", 401),
  );
  const expired = vi.fn();
  render(
    <Worklist
      client={api}
      onOpenTask={vi.fn()}
      onSessionExpired={expired}
      refreshIntervalMs={0}
    />,
  );
  await screen.findByText("Your session has ended. Sign in again.");
  await waitFor(() => assert.equal(expired.mock.calls.length, 1));
  assert.equal(
    screen.getByRole("button", { name: "Refresh" }).hasAttribute("disabled"),
    true,
  );
});

test("shows loading failure and can recover on retry", async () => {
  const api = client();
  vi.mocked(api.worklist)
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce({ items: [] });
  render(
    <Worklist
      client={api}
      onOpenTask={vi.fn()}
      onSessionExpired={vi.fn()}
      refreshIntervalMs={0}
    />,
  );
  fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
  assert.ok(
    await screen.findByText("No tasks in the loaded pages match this filter."),
  );
});

test("refreshes periodically and stops after unmount", async () => {
  const api = client();
  const { unmount } = render(
    <Worklist
      client={api}
      onOpenTask={vi.fn()}
      onSessionExpired={vi.fn()}
      refreshIntervalMs={20}
    />,
  );
  await waitFor(() =>
    assert.ok(vi.mocked(api.worklist).mock.calls.length >= 2),
  );
  unmount();
  const count = vi.mocked(api.worklist).mock.calls.length;
  await new Promise((resolve) => setTimeout(resolve, 45));
  assert.equal(vi.mocked(api.worklist).mock.calls.length, count);
});

test("keeps an action error visible after refreshing", async () => {
  const api = client();
  vi.mocked(api.worklist).mockResolvedValue({ items: [available] });
  vi.mocked(api.claim).mockRejectedValueOnce(
    new GetriebeError("forbidden", "denied", 403),
  );
  render(
    <Worklist
      client={api}
      onOpenTask={vi.fn()}
      onSessionExpired={vi.fn()}
      refreshIntervalMs={0}
    />,
  );
  fireEvent.click(await screen.findByRole("button", { name: "Claim" }));
  await waitFor(() =>
    assert.equal(vi.mocked(api.worklist).mock.calls.length, 2),
  );
  assert.ok(
    await screen.findByText(
      "The action could not be completed. Refresh and try again.",
    ),
  );
});
