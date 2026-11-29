import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  type Activity,
  ApiError,
  bpmn,
  execution,
  instance,
  retry,
  serviceAttempt,
  serviceAttempts,
  type WaitingJoin,
} from "./api.js";
import { Diagram, type DiagramState, readDiagram } from "./Diagram.js";
import {
  activityName,
  displayDate,
  LoadStatus,
  nameFromId,
  PageHeading,
  Status,
} from "./Operations.js";
import { type AuthFailure, handleAuth, useResource } from "./resources.js";
import { href, instanceHref } from "./routes.js";

async function optionalMissing<T>(request: Promise<T>): Promise<T | undefined> {
  try {
    return await request;
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return undefined;
    throw error;
  }
}

async function readInstance(id: string) {
  const detail = await instance(id);
  const [xml, history] = await Promise.all([
    optionalMissing(bpmn(detail.versionId)),
    optionalMissing(execution(id)),
  ]);
  return { detail, xml, history };
}

function scopeLabel(
  path: Activity["scopePath"],
  names: ReadonlyMap<string, string>,
) {
  return path
    ?.map(
      (entry) =>
        `${names.get(entry.bpmnElementId) ?? entry.bpmnElementId} (${entry.id})`,
    )
    .join(" / ");
}

function caller(scopePath: Activity["scopePath"]) {
  return scopePath?.find((scope) => scope.targetVersionId !== undefined)
    ?.bpmnElementId;
}

function diagramActivity(item: Activity, versionId: string | undefined) {
  return item.versionId === versionId
    ? item.bpmnElementId
    : caller(item.scopePath);
}

function activityForIssue(
  issue: { taskId?: string; serviceExecutionId?: string },
  items: readonly Activity[],
) {
  return items.find(
    (item) => item.id === (issue.serviceExecutionId ?? issue.taskId),
  );
}

function diagramStates(
  items: readonly Activity[],
  issues: readonly {
    bpmnElementId?: string;
    taskId?: string;
    serviceExecutionId?: string;
  }[],
  joins: readonly WaitingJoin[],
  versionId: string | undefined,
) {
  const states = new Map<string, DiagramState>();
  for (const item of items) {
    if (item.versionId !== versionId) continue;
    if (item.state === "completed") states.set(item.bpmnElementId, "completed");
    if (item.state === "withdrawn" && !states.has(item.bpmnElementId))
      states.set(item.bpmnElementId, "withdrawn");
  }
  for (const item of items) {
    const element = diagramActivity(item, versionId);
    if (element && item.state !== "completed" && item.state !== "withdrawn")
      states.set(element, "open");
  }
  for (const join of joins)
    states.set(caller(join.scopePath) ?? join.bpmnElementId, "waiting");
  for (const issue of issues) {
    const item = activityForIssue(issue, items);
    const element = item
      ? diagramActivity(item, versionId)
      : issue.bpmnElementId;
    if (element) states.set(element, "problem");
  }
  return states;
}

function Attempts({
  id,
  onAuth,
  onChange,
}: {
  id: string;
  onAuth: AuthFailure;
  onChange: () => void;
}) {
  const [confirm, setConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState("");
  const mutation = useRef(false);
  const mounted = useRef(false);
  const previous = useRef<string | undefined>(undefined);
  const read = useCallback(async () => {
    const attempts = await serviceAttempts(id);
    const latest = attempts.at(-1);
    const diagnosed =
      latest && ["failed", "conflict", "unknown"].includes(latest.state)
        ? await serviceAttempt(id, latest.id)
        : latest;
    return { attempts, latest: diagnosed };
  }, [id]);
  const load = useResource(read, onAuth, 2_000);
  const latest = load.data?.latest;
  const version = latest && `${latest.id}:${latest.state}`;

  useEffect(() => {
    if (
      version &&
      previous.current !== undefined &&
      version !== previous.current
    )
      onChange();
    previous.current = version;
  }, [version, onChange]);

  async function tryAgain() {
    if (mutation.current) return;
    mutation.current = true;
    setSubmitting(true);
    setConfirm(false);
    setNotice("");
    try {
      await retry(id);
      if (mounted.current) setNotice("A new service attempt was requested.");
    } catch (error) {
      if (mounted.current && !handleAuth(error, onAuth))
        setNotice(
          "The retry could not be confirmed. The server’s current attempts are shown below.",
        );
    } finally {
      if (mounted.current) {
        load.refresh();
        onChange();
        setSubmitting(false);
      }
      mutation.current = false;
    }
  }

  const canRetry =
    latest && ["failed", "conflict", "unknown"].includes(latest.state);
  return (
    <section className="attempts flow" aria-label="Service attempts">
      <h3>Service attempts</h3>
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      <LoadStatus
        loading={load.loading && !load.data}
        error={load.error}
        label="service attempts"
      />
      {load.error && (
        <button
          className="button button-secondary"
          type="button"
          onClick={load.refresh}
        >
          Refresh attempts
        </button>
      )}
      {load.data && (
        <ol className="attempt-list">
          {load.data.attempts.map((attempt) => (
            <li key={attempt.id}>
              <Status state={attempt.state} />
              <time dateTime={attempt.createdAt}>
                {displayDate(attempt.createdAt)}
              </time>
              <span className="muted break-word">{attempt.id}</span>
            </li>
          ))}
        </ol>
      )}
      {latest?.diagnostic && (
        <p className="notice notice-error">{latest.diagnostic}</p>
      )}
      {canRetry && !confirm && (
        <button
          className="button"
          type="button"
          disabled={submitting || load.loading || load.error}
          onClick={() => setConfirm(true)}
        >
          Retry service task
        </button>
      )}
      {canRetry && confirm && (
        <div className="retry-confirm flow">
          <p>
            This starts a new attempt with the current inputs. A previous
            attempt may already have affected an external system.
          </p>
          <div className="inline-actions">
            <button
              className="button"
              type="button"
              disabled={submitting || load.loading || load.error}
              onClick={() => void tryAgain()}
            >
              Confirm retry
            </button>
            <button
              className="button button-secondary"
              type="button"
              onClick={() => setConfirm(false)}
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

export function Instance({
  id,
  element,
  executionId,
  onAuth,
}: {
  id: string;
  element: string;
  executionId: string;
  onAuth: AuthFailure;
}) {
  const read = useCallback(() => readInstance(id), [id]);
  const load = useResource(read, onAuth, 10_000);
  const view = load.data;
  const xml = view?.xml;
  const diagram = useMemo(() => (xml ? readDiagram(xml) : undefined), [xml]);
  const names = diagram?.names ?? new Map<string, string>();
  const detail = view?.detail;
  const items = view?.history?.activities ?? detail?.activities ?? [];
  const joins = view?.history?.waitingJoins ?? [];
  const issues = detail?.issues ?? [];
  const modeledErrors = detail?.modeledErrors ?? [];
  const versionId = detail?.versionId;
  const states = diagramStates(items, issues, joins, versionId);
  const edges = new Set(
    joins
      .filter((join) => !caller(join.scopePath))
      .flatMap((join) =>
        join.arrived.map((source) =>
          JSON.stringify([source, join.bpmnElementId]),
        ),
      ),
  );
  const shown = element
    ? items.filter(
        (item) =>
          item.id === executionId ||
          diagramActivity(item, versionId) === element,
      )
    : items;
  const allIssues = element
    ? issues.filter((issue) => {
        const item = activityForIssue(issue, items);
        return item ? shown.includes(item) : issue.bpmnElementId === element;
      })
    : issues;
  const active =
    shown.find((item) => item.id === executionId) ??
    (element && shown.length === 1 ? shown[0] : undefined);
  const service = active?.kind === "service" ? active.id : undefined;
  const visibleJoins = element
    ? joins.filter(
        (join) => (caller(join.scopePath) ?? join.bpmnElementId) === element,
      )
    : joins;
  const name = (nodeId: string) => names.get(nodeId) || nameFromId(nodeId);
  const joinName = (join: WaitingJoin, nodeId: string) =>
    caller(join.scopePath) ? nameFromId(nodeId) : name(nodeId);

  return (
    <>
      <a className="back-link" href={href("instances")}>
        All instances
      </a>
      <PageHeading
        title={
          detail
            ? (diagram?.processName ??
              items[0]?.modelName ??
              "Process instance")
            : "Process instance"
        }
        refresh={load.refresh}
        loading={load.loading}
      >
        <div className="instance-meta">
          <span>{id}</span>
          {detail && (
            <>
              <Status state={detail.status} />
              <span title={detail.versionId}>
                Version {detail.versionId.slice(0, 8)}
              </span>
            </>
          )}
        </div>
      </PageHeading>
      <LoadStatus
        loading={load.loading && !view}
        error={load.error}
        label="the process instance"
      />
      {view && (
        <>
          <section className="panel flow" aria-label="Executing model">
            <div className="subheading">
              <h2>Execution diagram</h2>
              <ul
                className="legend diagram-legend"
                aria-label="Execution states"
              >
                <li>
                  <span className="swatch" data-diagram="open" />
                  Open
                </li>
                <li>
                  <span className="swatch" data-diagram="completed" />
                  Completed
                </li>
                <li>
                  <span className="swatch" data-diagram="problem" />
                  Problem
                </li>
                <li>
                  <span className="swatch" data-diagram="waiting" />
                  Waiting
                </li>
              </ul>
            </div>
            {diagram !== undefined ? (
              <Diagram
                diagram={diagram}
                states={states}
                selection={element}
                href={(next) => instanceHref(id, next)}
                arrivedEdges={edges}
              />
            ) : (
              <p className="empty">
                Diagram layout unavailable. Inspect the execution details below.
              </p>
            )}
          </section>
          <section className="panel flow" aria-labelledby="execution-heading">
            <div className="subheading">
              <h2 id="execution-heading">
                {element
                  ? active &&
                    active.versionId !== versionId &&
                    active.bpmnElementId === element
                    ? activityName(active)
                    : name(element)
                  : "Execution details"}
              </h2>
              {element && <a href={instanceHref(id)}>Show all activities</a>}
            </div>
            {view.history === undefined && (
              <p className="muted">
                Execution history is unavailable. Current task information is
                shown below.
              </p>
            )}
            {visibleJoins.length > 0 && (
              <ul className="plain-list">
                {visibleJoins.map((join) => (
                  <li
                    className="wait-note"
                    key={JSON.stringify([join.bpmnElementId, join.scopePath])}
                  >
                    <strong>{joinName(join, join.bpmnElementId)}</strong>
                    {scopeLabel(join.scopePath, names) && (
                      <span className="muted cell-sub">
                        {scopeLabel(join.scopePath, names)}
                      </span>
                    )}
                    <div>
                      Waiting for{" "}
                      {join.waitingFor
                        .map((nodeId) => joinName(join, nodeId))
                        .join(", ")}
                      .
                    </div>
                    <div className="muted">
                      Arrived from{" "}
                      {join.arrived
                        .map((nodeId) => joinName(join, nodeId))
                        .join(", ")}
                      .
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {!element && modeledErrors.length > 0 && (
              <section aria-label="BPMN Error history">
                <h3>BPMN Error history</h3>
                <ul className="plain-list">
                  {modeledErrors.map(
                    ({ at, errorCode, source, scopePath, handler }) => (
                      <li
                        className="wait-note"
                        key={`${at}/${source.bpmnElementId}/${scopePath?.at(-1)?.id ?? source.versionId}`}
                      >
                        <strong>{errorCode}</strong>
                        <time className="muted cell-sub" dateTime={at}>
                          {displayDate(at)}
                        </time>
                        <div>
                          Error End Event <code>{source.bpmnElementId}</code> in
                          version <code>{source.versionId}</code>
                        </div>
                        {handler ? (
                          <div>
                            Error Boundary Event{" "}
                            <code>{handler.bpmnElementId}</code> in version{" "}
                            <code>{handler.versionId}</code> handled execution{" "}
                            <code>{handler.callExecutionId}</code>.
                          </div>
                        ) : (
                          <div>Unhandled</div>
                        )}
                        {scopePath && (
                          <ol aria-label="Execution path">
                            {scopePath.map((scope) => (
                              <li key={scope.id}>
                                <code>{scope.bpmnElementId}</code> ·{" "}
                                <code>{scope.id}</code>
                                {scope.targetVersionId && (
                                  <>
                                    {" "}
                                    · version{" "}
                                    <code>{scope.targetVersionId}</code>
                                  </>
                                )}
                              </li>
                            ))}
                          </ol>
                        )}
                      </li>
                    ),
                  )}
                </ul>
              </section>
            )}
            {allIssues.length > 0 && (
              <ul className="plain-list">
                {allIssues.map((issue) => (
                  <li className="notice notice-error" key={issue.key}>
                    <strong>{issue.title}</strong>
                    {issue.detail && (
                      <span className="cell-sub">{issue.detail}</span>
                    )}
                    {issue.bpmnElementId && issue.bpmnElementId !== element && (
                      <a
                        className="cell-sub"
                        href={instanceHref(
                          id,
                          issue.bpmnElementId,
                          issue.serviceExecutionId,
                        )}
                      >
                        Inspect {name(issue.bpmnElementId)}
                      </a>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {shown.length > 0 ? (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Activity / execution</th>
                      <th scope="col">State</th>
                      <th scope="col">Opened</th>
                      <th scope="col">Assigned to</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shown.map((item) => (
                      <tr key={item.id} data-selected={active?.id === item.id}>
                        <td>
                          <a
                            href={instanceHref(id, item.bpmnElementId, item.id)}
                            aria-current={
                              active?.id === item.id ? "true" : undefined
                            }
                          >
                            {item.versionId === versionId
                              ? (names.get(item.bpmnElementId) ??
                                activityName(item))
                              : activityName(item)}
                          </a>
                          <span className="muted cell-sub">{item.id}</span>
                          {scopeLabel(item.scopePath, names) && (
                            <span className="muted cell-sub">
                              {scopeLabel(item.scopePath, names)}
                            </span>
                          )}
                        </td>
                        <td>
                          <Status state={item.state} />
                        </td>
                        <td>
                          <time dateTime={item.openedAt}>
                            {displayDate(item.openedAt)}
                          </time>
                        </td>
                        <td>{item.assignee ?? item.role ?? "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              visibleJoins.length === 0 &&
              allIssues.length === 0 && (
                <p className="empty">No task executions to show.</p>
              )
            )}
            {service && (
              <Attempts
                id={service}
                key={service}
                onAuth={onAuth}
                onChange={load.refresh}
              />
            )}
          </section>
        </>
      )}
    </>
  );
}
