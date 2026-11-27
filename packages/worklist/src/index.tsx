import { Button } from "@base-ui/react/button";
import {
  type GetriebeClient,
  GetriebeError,
  type TaskPage,
  type TaskSummary,
} from "@getriebe/http-client";
import { useCallback, useEffect, useRef, useState } from "react";

export interface WorklistProps {
  readonly client: GetriebeClient;
  readonly onOpenTask: (task: TaskSummary) => void;
  readonly onSessionExpired: () => void;
  readonly refreshIntervalMs?: number;
  readonly pageSize?: number;
}

type Filter = "all" | "available" | "assigned";
type View = "loading" | "ready" | "error" | "expired";

export function Worklist({
  client,
  onOpenTask,
  onSessionExpired,
  refreshIntervalMs = 30_000,
  pageSize = 25,
}: WorklistProps) {
  const [view, setView] = useState<View>("loading");
  const [page, setPage] = useState<TaskPage>({ items: [] });
  const [filter, setFilter] = useState<Filter>("all");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const active = useRef(false);
  const epoch = useRef(0);
  const expired = useRef(false);
  const refreshButton = useRef<HTMLButtonElement>(null);
  const openButtons = useRef(new Map<string, HTMLElement>());
  const pendingFocus = useRef<string | null>(null);
  const sessionCallback = useRef(onSessionExpired);
  sessionCallback.current = onSessionExpired;

  const report = useCallback((error: unknown, fallback: string) => {
    if (error instanceof GetriebeError && error.kind === "unauthenticated") {
      if (!expired.current) {
        expired.current = true;
        setView("expired");
        sessionCallback.current();
      }
      return;
    }
    setMessage(fallback);
  }, []);

  const refresh = useCallback(
    async (notice = "") => {
      if (active.current || expired.current) return;
      active.current = true;
      setBusy(true);
      const current = epoch.current;
      try {
        const result = await client.worklist({ limit: pageSize });
        if (epoch.current !== current) return;
        setPage(result);
        setView("ready");
        setMessage(notice);
      } catch (error) {
        if (epoch.current !== current) return;
        report(error, "The worklist could not be loaded. Try again.");
        setView((previous) => (previous === "loading" ? "error" : previous));
      } finally {
        if (epoch.current === current) {
          active.current = false;
          setBusy(false);
        }
      }
    },
    [client, pageSize, report],
  );

  useEffect(() => {
    epoch.current += 1;
    active.current = false;
    expired.current = false;
    setView("loading");
    setPage({ items: [] });
    setMessage("");
    void refresh();
    const timer =
      refreshIntervalMs > 0
        ? window.setInterval(() => void refresh(), refreshIntervalMs)
        : undefined;
    return () => {
      epoch.current += 1;
      if (timer !== undefined) window.clearInterval(timer);
    };
  }, [refresh, refreshIntervalMs]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: focus follows the rendered page after an action.
  useEffect(() => {
    if (pendingFocus.current !== null && view === "ready") {
      (
        openButtons.current.get(pendingFocus.current) ?? refreshButton.current
      )?.focus();
      pendingFocus.current = null;
    }
  }, [page, view]);

  async function more() {
    if (!page.nextCursor || active.current || expired.current) return;
    active.current = true;
    setBusy(true);
    const current = epoch.current;
    try {
      const next = await client.worklist({
        limit: pageSize,
        cursor: page.nextCursor,
      });
      if (current !== epoch.current) return;
      setPage((previous) => ({
        ...next,
        items: [
          ...previous.items,
          ...next.items.filter(
            (item) => !previous.items.some((old) => old.id === item.id),
          ),
        ],
      }));
      setMessage("");
    } catch (error) {
      if (current === epoch.current)
        report(error, "More tasks could not be loaded. Try again.");
    } finally {
      if (current === epoch.current) {
        active.current = false;
        setBusy(false);
      }
    }
  }

  async function act(item: TaskSummary, action: "claim" | "release") {
    if (active.current || expired.current) return;
    active.current = true;
    setBusy(true);
    const current = epoch.current;
    let notice = "";
    try {
      await client[action](item.id);
    } catch (error) {
      if (current !== epoch.current) return;
      if (error instanceof GetriebeError && error.kind === "conflict")
        notice = "The task changed. The list has been refreshed.";
      else {
        notice = "The action could not be completed. Refresh and try again.";
        report(error, notice);
      }
    } finally {
      if (current === epoch.current) {
        active.current = false;
        setBusy(false);
      }
    }
    if (current === epoch.current && !expired.current) {
      pendingFocus.current = item.id;
      await refresh(notice);
    }
  }

  const items = page.items.filter(
    (item) =>
      filter === "all" ||
      (filter === "available"
        ? item.actions.includes("claim")
        : item.assignee !== undefined),
  );
  return (
    <section className="gt-worklist" aria-label="Worklist">
      <div className="gt-worklist__header">
        <h2>Worklist</h2>
        <Button
          className="gt-worklist__button"
          ref={refreshButton}
          disabled={busy || view === "expired"}
          onClick={() => void refresh()}
        >
          Refresh
        </Button>
      </div>
      <div className="gt-worklist__filter">
        <label>
          Show{" "}
          <select
            aria-label="Show tasks"
            value={filter}
            onChange={(event) => setFilter(event.target.value as Filter)}
          >
            <option value="all">All loaded tasks</option>
            <option value="available">Available</option>
            <option value="assigned">Assigned</option>
          </select>
        </label>
      </div>
      {message && (
        <p className="gt-worklist__notice" role="alert">
          {message}
        </p>
      )}
      {view === "loading" && <p role="status">Loading tasks…</p>}
      {view === "error" && (
        <Button
          className="gt-worklist__button"
          disabled={busy}
          onClick={() => void refresh()}
        >
          Try again
        </Button>
      )}
      {view === "expired" && (
        <p role="status">Your session has ended. Sign in again.</p>
      )}
      {view === "ready" && (
        <>
          {items.length === 0 ? (
            <p role="status">No tasks in the loaded pages match this filter.</p>
          ) : (
            <ul className="gt-worklist__items">
              {items.map((item) => (
                <li className="gt-worklist__item" key={item.id}>
                  <div>
                    <h3>{item.bpmnElementId}</h3>
                    <p>
                      Process {item.modelId} · Instance {item.instanceId}
                    </p>
                    <p>{item.assignee ? "Assigned" : "Available"}</p>
                  </div>
                  <div className="gt-worklist__actions">
                    <Button
                      className="gt-worklist__button"
                      ref={(element) => {
                        if (element) openButtons.current.set(item.id, element);
                        else openButtons.current.delete(item.id);
                      }}
                      onClick={() => onOpenTask(item)}
                    >
                      Open
                    </Button>
                    {item.actions.includes("claim") && (
                      <Button
                        className="gt-worklist__button"
                        disabled={busy}
                        onClick={() => void act(item, "claim")}
                      >
                        Claim
                      </Button>
                    )}
                    {item.actions.includes("release") && (
                      <Button
                        className="gt-worklist__button"
                        disabled={busy}
                        onClick={() => void act(item, "release")}
                      >
                        Release
                      </Button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
          {page.nextCursor && (
            <Button
              className="gt-worklist__button"
              disabled={busy}
              onClick={() => void more()}
            >
              Load more
            </Button>
          )}
        </>
      )}
    </section>
  );
}
