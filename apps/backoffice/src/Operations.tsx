import { type FormEvent, type ReactNode, useCallback, useState } from "react";
import {
  type Activity,
  type AgeBand,
  activities,
  instances,
  models,
  operations,
  problems,
} from "./api.js";
import { type AuthFailure, usePages, useResource } from "./resources.js";
import { type ActivityFilters, href, instanceHref } from "./routes.js";

const ageBands = [
  { value: "under-hour", label: "Under 1 hour" },
  { value: "under-day", label: "1–24 hours" },
  { value: "day-or-more", label: "24 hours or more" },
] as const satisfies readonly { value: AgeBand; label: string }[];

const dateFormatter = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "short",
});

export function displayDate(value: string) {
  const time = Date.parse(value);
  return Number.isFinite(time) ? dateFormatter.format(time) : value;
}

export function nameFromId(id: string) {
  const words = id
    .replace(/([a-z0-9])([A-Z])/gu, "$1 $2")
    .replace(/[-_]+/gu, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function activityName(item: Pick<Activity, "name" | "bpmnElementId">) {
  return item.name ?? nameFromId(item.bpmnElementId);
}

function age(openedAt: string, asOf: string) {
  const elapsed = (Date.parse(asOf) - Date.parse(openedAt)) / 60_000;
  if (!Number.isFinite(elapsed)) return "Unavailable";
  const minutes = Math.max(0, Math.floor(elapsed));
  if (minutes === 0) return "<1 min";
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hr ${minutes % 60} min`;
  return `${Math.floor(hours / 24)} d ${hours % 24} hr`;
}

export function Status({ state }: { state: string }) {
  const label =
    (
      {
        active: "Running",
        open: "Unclaimed",
        claimed: "Assigned",
        completed: "Completed",
        running: "Running",
        waiting: "Waiting",
        pending: "Pending",
        failed: "Failed",
        withdrawn: "Withdrawn",
        conflict: "Conflict",
        unknown: "Outcome unknown",
      } as Record<string, string>
    )[state] ?? nameFromId(state);
  return (
    <span className="status" data-status={state}>
      {label}
    </span>
  );
}

export function PageHeading({
  title,
  children,
  refresh,
  loading,
}: {
  title: string;
  children?: ReactNode;
  refresh?: () => void;
  loading?: boolean;
}) {
  return (
    <div className="heading">
      <div>
        <h1>{title}</h1>
        {children}
      </div>
      {refresh && (
        <button
          className="button button-secondary"
          type="button"
          onClick={refresh}
          disabled={loading}
        >
          Refresh
        </button>
      )}
    </div>
  );
}

export function LoadStatus({
  loading,
  error,
  label,
}: {
  loading: boolean;
  error: boolean;
  label: string;
}) {
  if (error)
    return (
      <p className="notice notice-error" role="alert">
        Could not load {label}. Choose Refresh to try again.
      </p>
    );
  if (loading)
    return (
      <p className="loading-label" role="status">
        Loading {label}…
      </p>
    );
  return null;
}

function Paging({
  more,
  pending,
  pageError,
}: {
  more: (() => Promise<void>) | undefined;
  pending: boolean;
  pageError: boolean;
}) {
  return (
    <>
      {pageError && (
        <p className="notice notice-error" role="alert">
          Could not load more results. Try again.
        </p>
      )}
      {more && (
        <button
          className="button button-secondary"
          type="button"
          onClick={() => void more()}
          disabled={pending}
        >
          {pending ? "Loading…" : "Load more"}
        </button>
      )}
    </>
  );
}

function total(item: { counts: Readonly<Record<AgeBand, number>> }) {
  return ageBands.reduce((sum, { value }) => sum + item.counts[value], 0);
}

export function Dashboard({ onAuth }: { onAuth: AuthFailure }) {
  const { data, loading, error, refresh } = useResource(operations, onAuth);
  const largest =
    data?.backlog.reduce((max, row) => Math.max(max, total(row)), 1) ?? 1;
  return (
    <>
      <PageHeading
        title="Operations dashboard"
        refresh={refresh}
        loading={loading}
      />
      <LoadStatus
        loading={loading && !data}
        error={error}
        label="the dashboard"
      />
      {data && (
        <>
          <dl className="metrics">
            <div>
              <dt>Running instances</dt>
              <dd>
                <a href={href("instances", { status: "active" })}>
                  {data.activeInstances}
                  <span className="sr-only"> running instances</span>
                </a>
              </dd>
            </div>
            <div>
              <dt>Open problems</dt>
              <dd>
                <a href={href("problems")}>
                  {data.openProblems}
                  <span className="sr-only"> open problems</span>
                </a>
              </dd>
            </div>
          </dl>
          <section className="panel flow" aria-labelledby="backlog-title">
            <h2 id="backlog-title">Activity backlog</h2>
            <p className="muted">Open task executions by time since opening</p>
            {data.backlog.length === 0 ? (
              <p className="empty">No open activities.</p>
            ) : (
              <>
                <ul className="legend" aria-label="Age bands">
                  {ageBands.map(({ value, label }) => (
                    <li key={value}>
                      <span className="swatch" data-band={value} />
                      {label}
                    </li>
                  ))}
                </ul>
                <div className="backlog">
                  {data.backlog.map((item) => {
                    const count = total(item);
                    const name = activityName(item);
                    return (
                      <div
                        className="backlog-row"
                        key={JSON.stringify([
                          item.versionId,
                          item.bpmnElementId,
                        ])}
                      >
                        <div className="backlog-label">
                          <strong>{name}</strong>
                          <span>
                            {item.modelName ?? nameFromId(item.modelId)} ·{" "}
                            {item.versionId.slice(0, 8)}
                          </span>
                        </div>
                        <div className="backlog-track">
                          <div
                            className="backlog-bar"
                            style={{
                              inlineSize: `${(100 * count) / largest}%`,
                            }}
                          >
                            {ageBands.map(({ value, label }) => {
                              const qty = item.counts[value];
                              return qty === 0 ? null : (
                                <a
                                  data-band={value}
                                  style={{ flexGrow: qty }}
                                  key={value}
                                  title={`${qty} · ${label}`}
                                  aria-label={`${name}, ${label}: ${qty} open`}
                                  href={href("activities", {
                                    versionId: item.versionId,
                                    bpmnElementId: item.bpmnElementId,
                                    age: value,
                                    asOf: data.asOf,
                                  })}
                                >
                                  {qty}
                                </a>
                              );
                            })}
                          </div>
                        </div>
                        <span className="backlog-total">
                          {count}
                          <span className="sr-only"> total</span>
                        </span>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
            <p className="muted snapshot">
              As of <time dateTime={data.asOf}>{displayDate(data.asOf)}</time>
            </p>
          </section>
        </>
      )}
    </>
  );
}

export function InstanceList({
  modelId,
  status,
  onAuth,
}: {
  modelId: string;
  status: string;
  onAuth: AuthFailure;
}) {
  const [model, setModel] = useState(modelId);
  const [state, setState] = useState(status);
  const read = useCallback(
    (cursor?: string) => instances({ modelId, status, cursor }),
    [modelId, status],
  );
  const page = usePages(read, onAuth);
  const catalog = useResource(models, onAuth);
  function filter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    location.hash = href("instances", { modelId: model.trim(), status: state });
  }
  const modelLabels = new Map(
    catalog.data?.map(({ id, name }) => [id, nameFromId(name)]),
  );
  return (
    <>
      <PageHeading
        title="Process instances"
        refresh={page.refresh}
        loading={page.loading}
      />
      <form className="filters" onSubmit={filter}>
        <label>
          Model
          <input
            list="instance-models"
            value={model}
            onChange={(event) => setModel(event.target.value)}
            placeholder="All models"
          />
        </label>
        <datalist id="instance-models">
          {catalog.data?.map(({ id, name }) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </datalist>
        <label>
          Status
          <select
            value={state}
            onChange={(event) => setState(event.target.value)}
          >
            <option value="">All statuses</option>
            <option value="active">Running</option>
            <option value="completed">Completed</option>
            <option value="failed">Failed</option>
          </select>
        </label>
        <button className="button button-secondary" type="submit">
          Apply filters
        </button>
        {(modelId || status) && <a href={href("instances")}>Clear filters</a>}
      </form>
      <LoadStatus
        loading={page.loading && !page.data}
        error={page.error}
        label="process instances"
      />
      {page.items &&
        (page.items.length > 0 ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th scope="col">Instance</th>
                  <th scope="col">Model / version</th>
                  <th scope="col">Status</th>
                  <th scope="col">Started</th>
                </tr>
              </thead>
              <tbody>
                {page.items.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <a href={instanceHref(item.id)}>{item.id}</a>
                    </td>
                    <td>
                      {item.title ??
                        modelLabels.get(item.modelId) ??
                        nameFromId(item.modelId)}
                      <span className="muted cell-sub" title={item.versionId}>
                        {item.versionId.slice(0, 8)}
                      </span>
                    </td>
                    <td>
                      <Status state={item.status} />
                    </td>
                    <td>
                      <time dateTime={item.createdAt}>
                        {displayDate(item.createdAt)}
                      </time>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="empty">No instances match these filters.</p>
        ))}
      <Paging {...page} />
    </>
  );
}

export function ActivityList({
  filters,
  onAuth,
}: {
  filters: ActivityFilters;
  onAuth: AuthFailure;
}) {
  const [draft, setDraft] = useState(filters);
  const read = useCallback(
    (cursor?: string) => activities({ ...filters, cursor }),
    [filters],
  );
  const page = usePages(read, onAuth);
  const asOf = filters.asOf || new Date().toISOString();
  function filter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    location.hash = href("activities", { ...draft });
  }
  return (
    <>
      <PageHeading
        title="Open activities"
        refresh={page.refresh}
        loading={page.loading}
      >
        {filters.bpmnElementId && (
          <p className="muted">
            {nameFromId(filters.bpmnElementId)}
            {filters.versionId && ` · ${filters.versionId.slice(0, 8)}`}
          </p>
        )}
      </PageHeading>
      <form className="filters" onSubmit={filter}>
        <label>
          Type
          <select
            value={draft.kind}
            onChange={(event) =>
              setDraft({ ...draft, kind: event.target.value })
            }
          >
            <option value="">All task types</option>
            <option value="user">User Task</option>
            <option value="service">Service Task</option>
          </select>
        </label>
        <label>
          Status
          <select
            value={draft.state}
            onChange={(event) =>
              setDraft({ ...draft, state: event.target.value })
            }
          >
            <option value="">All statuses</option>
            <option value="open">Unclaimed</option>
            <option value="claimed">Assigned</option>
            <option value="waiting">Waiting</option>
            <option value="running">Running</option>
            <option value="failed">Failed</option>
            <option value="conflict">Conflict</option>
            <option value="unknown">Outcome unknown</option>
          </select>
        </label>
        <label>
          Age
          <select
            value={draft.age}
            onChange={(event) =>
              setDraft({ ...draft, age: event.target.value })
            }
          >
            <option value="">All ages</option>
            {ageBands.map(({ value, label }) => (
              <option value={value} key={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <button className="button button-secondary" type="submit">
          Apply filters
        </button>
        {Object.values(filters).some(Boolean) && (
          <a href={href("activities")}>Clear filters</a>
        )}
      </form>
      <LoadStatus
        loading={page.loading && !page.data}
        error={page.error}
        label="open activities"
      />
      {page.items &&
        (page.items.length > 0 ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th scope="col">Activity</th>
                  <th scope="col">Instance</th>
                  <th scope="col">Status</th>
                  <th scope="col">Open for</th>
                  <th scope="col">Assigned to</th>
                  <th scope="col">Due</th>
                </tr>
              </thead>
              <tbody>
                {page.items.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <a
                        href={instanceHref(
                          item.instanceId,
                          item.bpmnElementId,
                          item.id,
                        )}
                      >
                        {activityName(item)}
                      </a>
                      <span className="muted cell-sub">
                        {item.kind === "user" ? "User Task" : "Service Task"} ·{" "}
                        {item.id}
                      </span>
                    </td>
                    <td>
                      <a href={instanceHref(item.instanceId)}>
                        {item.instanceId}
                      </a>
                    </td>
                    <td>
                      <Status state={item.state} />
                    </td>
                    <td>
                      <time
                        dateTime={item.openedAt}
                        title={displayDate(item.openedAt)}
                      >
                        {age(item.openedAt, asOf)}
                      </time>
                    </td>
                    <td>{item.assignee ?? item.role ?? "—"}</td>
                    <td>
                      {item.dueAt ? (
                        <time dateTime={item.dueAt}>
                          {displayDate(item.dueAt)}
                        </time>
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="empty">No open activities match these filters.</p>
        ))}
      <Paging {...page} />
    </>
  );
}

export function ProblemList({ onAuth }: { onAuth: AuthFailure }) {
  const page = usePages(problems, onAuth, 30_000);
  return (
    <>
      <PageHeading
        title="Process problems"
        refresh={page.refresh}
        loading={page.loading}
      />
      <LoadStatus
        loading={page.loading && !page.data}
        error={page.error}
        label="process problems"
      />
      {page.items &&
        (page.items.length > 0 ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th scope="col">Problem</th>
                  <th scope="col">Instance</th>
                  <th scope="col">Activity</th>
                  <th scope="col">Last seen</th>
                </tr>
              </thead>
              <tbody>
                {page.items.map((problem) => (
                  <tr key={problem.id}>
                    <td>
                      <a
                        href={instanceHref(
                          problem.instanceId,
                          problem.modeledError
                            ? undefined
                            : problem.bpmnElementId,
                          problem.serviceExecutionId ?? problem.taskId,
                        )}
                      >
                        {problem.title}
                      </a>
                      {problem.modeledError && (
                        <code className="cell-sub">
                          {problem.modeledError.errorCode}
                        </code>
                      )}
                    </td>
                    <td>
                      <a href={instanceHref(problem.instanceId)}>
                        {problem.instanceId}
                      </a>
                    </td>
                    <td>
                      {problem.bpmnElementId
                        ? nameFromId(problem.bpmnElementId)
                        : "—"}
                    </td>
                    <td>
                      {problem.lastOccurredAt ? (
                        <time dateTime={problem.lastOccurredAt}>
                          {displayDate(problem.lastOccurredAt)}
                        </time>
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="empty">No open problems.</p>
        ))}
      <Paging {...page} />
    </>
  );
}
