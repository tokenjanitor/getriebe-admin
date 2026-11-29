import { readScopePath, type SubProcessExecution } from "@getriebe/http-client";

export interface Page<T> {
  readonly items: readonly T[];
  readonly nextCursor?: string;
}

export interface ModeledError {
  readonly errorCode: string;
  readonly at: string;
  readonly source: {
    readonly bpmnElementId: string;
    readonly versionId: string;
  };
  readonly scopePath?: readonly ExecutionScope[];
  readonly handler?: {
    readonly bpmnElementId: string;
    readonly versionId: string;
    readonly callExecutionId: string;
  };
}

export interface Problem {
  readonly id: string;
  readonly modelId: string;
  readonly instanceId: string;
  readonly versionId: string;
  readonly title: string;
  readonly type: string;
  readonly bpmnElementId?: string;
  readonly lastOccurredAt?: string;
  readonly modeledError?: ModeledError;
  readonly taskId?: string;
  readonly serviceExecutionId?: string;
}

export interface InstanceSummary {
  readonly id: string;
  readonly modelId: string;
  readonly versionId: string;
  readonly title?: string;
  readonly status: "active" | "completed" | "failed";
  readonly createdAt: string;
}

export interface InstanceDetail extends InstanceSummary {
  readonly modeledErrors?: readonly ModeledError[];
  readonly issues: readonly {
    readonly key: string;
    readonly title: string;
    readonly detail?: string;
    readonly bpmnElementId?: string;
    readonly taskId?: string;
    readonly serviceExecutionId?: string;
  }[];
  readonly activities: readonly Activity[];
}

interface ExecutionScope extends SubProcessExecution {
  readonly targetVersionId?: string;
}

export interface Activity {
  readonly id: string;
  readonly instanceId: string;
  readonly modelId: string;
  readonly versionId: string;
  readonly bpmnElementId: string;
  readonly name?: string;
  readonly modelName?: string;
  readonly kind: "user" | "service";
  readonly state: string;
  readonly openedAt: string;
  readonly dueAt?: string;
  readonly role?: string;
  readonly assignee?: string;
  readonly scopePath?: readonly ExecutionScope[];
}

export interface WaitingJoin {
  readonly bpmnElementId: string;
  readonly arrived: readonly string[];
  readonly waitingFor: readonly string[];
  readonly scopePath?: readonly ExecutionScope[];
}

export type AgeBand = "under-hour" | "under-day" | "day-or-more";

export interface BacklogRow {
  readonly modelId: string;
  readonly versionId: string;
  readonly bpmnElementId: string;
  readonly name?: string;
  readonly modelName?: string;
  readonly counts: Readonly<Record<AgeBand, number>>;
}

export interface Operations {
  readonly asOf: string;
  readonly activeInstances: number;
  readonly openProblems: number;
  readonly backlog: readonly BacklogRow[];
}

export interface Attempt {
  readonly id: string;
  readonly state: string;
  readonly createdAt: string;
  readonly startedAt?: string;
  readonly endedAt?: string;
  readonly diagnostic?: string;
}

export class ApiError extends Error {
  readonly status: number;

  constructor(status: number) {
    super(`Server request failed (${status})`);
    this.status = status;
  }
}

type Query = Readonly<Record<string, string | undefined>>;
type JsonRecord = Record<string, unknown>;

async function request(path: string, init?: RequestInit): Promise<Response> {
  const response = await fetch(`/api/v1${path}`, {
    credentials: "same-origin",
    ...init,
  });
  if (!response.ok) throw new ApiError(response.status);
  return response;
}

async function json(path: string, init?: RequestInit): Promise<unknown> {
  return (await request(path, init)).json() as Promise<unknown>;
}

function record(value: unknown, context: string): JsonRecord {
  if (typeof value !== "object" || value === null || Array.isArray(value))
    throw new Error(`Invalid ${context}`);
  return value as JsonRecord;
}

function string(value: unknown): string {
  if (typeof value !== "string")
    throw new Error("Invalid server response field");
  return value;
}

function optionalString(value: unknown) {
  return value === undefined ? undefined : string(value);
}

function optional<T extends string, Value>(key: T, value: Value | undefined) {
  return value === undefined ? {} : ({ [key]: value } as Record<T, Value>);
}

function array<T>(value: unknown, read: (item: unknown) => T): T[] {
  if (!Array.isArray(value)) throw new Error("Invalid server response list");
  return value.map(read);
}

function count(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0)
    throw new Error("Invalid server response count");
  return value;
}

function scope(value: unknown) {
  if (value === undefined) return undefined;
  const path = readScopePath(value);
  if (!path || !Array.isArray(value)) throw new Error("Invalid activity scope");
  return path.map(
    (entry, index): ExecutionScope => ({
      ...entry,
      ...optional(
        "targetVersionId",
        optionalString(record(value[index], "activity scope").targetVersionId),
      ),
    }),
  );
}

function withQuery(path: string, values: Query) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined && value !== "") query.set(key, value);
  }
  const encoded = query.toString().replaceAll("+", "%20");
  return encoded === "" ? path : `${path}?${encoded}`;
}

function readPage<T>(
  value: unknown,
  read: (item: unknown) => T,
  context: string,
): Page<T> {
  const page = record(value, context);
  if (!Array.isArray(page.items)) throw new Error(`Invalid ${context}`);
  return {
    items: page.items.map(read),
    ...optional("nextCursor", optionalString(page.nextCursor)),
  };
}

function readModeledError(value: unknown): ModeledError {
  const item = record(value, "BPMN Error");
  const source = record(item.source, "Error End Event");
  const handler =
    item.handler === undefined
      ? undefined
      : record(item.handler, "Error Boundary Event");
  return {
    at: string(item.at),
    errorCode: string(item.errorCode),
    source: {
      bpmnElementId: string(source.bpmnElementId),
      versionId: string(source.versionId),
    },
    ...optional("scopePath", scope(item.scopePath)),
    ...(handler === undefined
      ? {}
      : {
          handler: {
            bpmnElementId: string(handler.bpmnElementId),
            versionId: string(handler.versionId),
            callExecutionId: string(handler.callExecutionId),
          },
        }),
  };
}

function readProblem(value: unknown): Problem {
  const item = record(value, "problem response");
  return {
    id: string(item.id),
    modelId: string(item.modelId),
    instanceId: string(item.instanceId),
    versionId: string(item.versionId),
    title: string(item.title),
    type: optionalString(item.type) ?? "workflow",
    ...optional(
      "modeledError",
      item.modeledError === undefined
        ? undefined
        : readModeledError(item.modeledError),
    ),
    ...optional("bpmnElementId", optionalString(item.bpmnElementId)),
    ...optional("lastOccurredAt", optionalString(item.lastOccurredAt)),
    ...optional("taskId", optionalString(item.taskId)),
    ...optional("serviceExecutionId", optionalString(item.serviceExecutionId)),
  };
}

function readSummary(value: unknown): InstanceSummary {
  const item = record(value, "process instance");
  if (
    item.status !== "active" &&
    item.status !== "completed" &&
    item.status !== "failed"
  )
    throw new Error("Invalid instance status");
  return {
    id: string(item.id),
    modelId: string(item.modelId),
    versionId: string(item.versionId),
    status: item.status,
    createdAt: string(item.createdAt),
    ...optional("title", optionalString(item.title)),
  };
}

function readActivity(value: unknown): Activity {
  const item = record(value, "activity");
  if (item.kind !== "user" && item.kind !== "service")
    throw new Error("Invalid activity kind");
  return {
    id: string(item.id),
    instanceId: string(item.instanceId),
    modelId: string(item.modelId),
    versionId: string(item.versionId),
    bpmnElementId: string(item.bpmnElementId),
    kind: item.kind,
    state: string(item.state),
    openedAt: string(item.openedAt),
    ...optional("name", optionalString(item.name)),
    ...optional("modelName", optionalString(item.modelName)),
    ...optional("dueAt", optionalString(item.dueAt)),
    ...optional("role", optionalString(item.role)),
    ...optional("assignee", optionalString(item.assignee)),
    ...optional("scopePath", scope(item.scopePath)),
  };
}

function person(value: unknown, key: string) {
  return value === undefined
    ? undefined
    : optionalString(record(value, "activity contact")[key]);
}

function liveActivity(
  value: unknown,
  summary: InstanceSummary,
  kind: "user" | "service",
): Activity {
  const task = record(value, "instance activity");
  return readActivity({
    ...task,
    instanceId: summary.id,
    modelId: task.modelId ?? summary.modelId,
    versionId: task.versionId ?? summary.versionId,
    kind,
    state:
      kind === "user" && task.assignee !== undefined ? "claimed" : task.state,
    openedAt:
      kind === "user"
        ? task.createdAt
        : array(task.attempts, (entry) => record(entry, "service attempt"))[0]
            ?.createdAt,
    assignee: person(task.assignee, "displayName"),
    role: person(task.role, "name"),
  });
}

export async function problems(cursor?: string): Promise<Page<Problem>> {
  return readPage(
    await json(withQuery("/admin/problems", { cursor })),
    readProblem,
    "problems page",
  );
}

export async function instances(
  filters: Query,
): Promise<Page<InstanceSummary>> {
  return readPage(
    await json(withQuery("/instances", filters)),
    readSummary,
    "instances page",
  );
}

export async function models(): Promise<
  readonly { id: string; name: string }[]
> {
  const items: { id: string; name: string }[] = [];
  let cursor: string | undefined;
  do {
    const page = readPage(
      await json(withQuery("/models", { cursor, limit: "100" })),
      (value) => {
        const model = record(value, "process model");
        const id = string(model.id);
        const identity =
          model.bpmnIdentity === undefined
            ? undefined
            : record(model.bpmnIdentity, "model identity");
        return { id, name: optionalString(identity?.processId) ?? id };
      },
      "models page",
    );
    items.push(...page.items);
    cursor = page.nextCursor;
  } while (cursor !== undefined);
  return items;
}

export async function instance(id: string): Promise<InstanceDetail> {
  const item = record(
    await json(`/instances/${encodeURIComponent(id)}`),
    "instance detail",
  );
  const summary = readSummary(item);
  return {
    ...summary,
    ...optional(
      "modeledErrors",
      item.modeledErrors === undefined
        ? undefined
        : array(item.modeledErrors, readModeledError),
    ),
    issues: array(item.issues, (value) => {
      const issue = record(value, "instance issue");
      return {
        key: JSON.stringify([
          issue.type,
          issue.bpmnElementId,
          issue.taskId,
          issue.attemptId,
          issue.serviceExecutionId,
          issue.title,
        ]),
        title: string(issue.title),
        ...optional("detail", optionalString(issue.detail)),
        ...optional("bpmnElementId", optionalString(issue.bpmnElementId)),
        ...optional("taskId", optionalString(issue.taskId)),
        ...optional(
          "serviceExecutionId",
          optionalString(issue.serviceExecutionId),
        ),
      };
    }),
    activities: [
      ...array(item.userTasks, (task) => liveActivity(task, summary, "user")),
      ...array(item.serviceTasks, (task) =>
        liveActivity(task, summary, "service"),
      ),
    ],
  };
}

export async function bpmn(versionId: string): Promise<string> {
  return (
    await request(`/model-versions/${encodeURIComponent(versionId)}/bpmn`)
  ).text();
}

export async function execution(instanceId: string) {
  const data = record(
    await json(`/admin/instances/${encodeURIComponent(instanceId)}/execution`),
    "instance execution",
  );
  return {
    activities: array(data.activities, readActivity),
    waitingJoins: array(data.waitingJoins, (entry): WaitingJoin => {
      const join = record(entry, "waiting join");
      return {
        bpmnElementId: string(join.bpmnElementId),
        arrived: array(join.arrived, string),
        waitingFor: array(join.waitingFor, string),
        ...optional("scopePath", scope(join.scopePath)),
      };
    }),
  };
}

export async function activities(filters: Query): Promise<Page<Activity>> {
  return readPage(
    await json(withQuery("/admin/activities", filters)),
    readActivity,
    "activities page",
  );
}

export async function operations(): Promise<Operations> {
  const data = record(await json("/admin/operations"), "operations dashboard");
  return {
    asOf: string(data.asOf),
    activeInstances: count(data.activeInstances),
    openProblems: count(data.openProblems),
    backlog: array(data.backlog, (entry) => {
      const item = record(entry, "backlog activity");
      const counts = record(item.counts, "backlog age bands");
      return {
        modelId: string(item.modelId),
        versionId: string(item.versionId),
        bpmnElementId: string(item.bpmnElementId),
        ...optional("name", optionalString(item.name)),
        ...optional("modelName", optionalString(item.modelName)),
        counts: {
          "under-hour": count(counts["under-hour"]),
          "under-day": count(counts["under-day"]),
          "day-or-more": count(counts["day-or-more"]),
        },
      };
    }),
  };
}

async function csrfHeaders(): Promise<Record<string, string>> {
  const response = record(await json("/session/csrf"), "session response");
  return { "X-CSRF-Token": string(response.csrfToken) };
}

export async function login(username: string, password: string): Promise<void> {
  await json("/login", {
    method: "POST",
    headers: { ...(await csrfHeaders()), "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
}

export async function logout(): Promise<void> {
  await request("/logout", { method: "POST", headers: await csrfHeaders() });
}

function readAttempt(value: unknown): Attempt {
  const item = record(value, "service attempt");
  const diagnostic =
    item.diagnostics === undefined
      ? undefined
      : array(item.diagnostics, (entry) => {
          const detail = record(entry, "attempt diagnostic");
          return string(detail.message);
        }).join(" · ");
  return {
    id: string(item.id),
    state: string(item.state),
    createdAt: string(item.createdAt),
    ...optional("startedAt", optionalString(item.startedAt)),
    ...optional("endedAt", optionalString(item.endedAt)),
    ...optional("diagnostic", diagnostic || undefined),
  };
}

function servicePath(id: string) {
  return `/service-tasks/${encodeURIComponent(id)}`;
}

export async function serviceAttempts(id: string): Promise<readonly Attempt[]> {
  const value = record(await json(servicePath(id)), "service execution");
  return array(value.attempts, readAttempt);
}

export async function serviceAttempt(
  id: string,
  attemptId: string,
): Promise<Attempt> {
  return readAttempt(
    await json(`${servicePath(id)}/attempts/${encodeURIComponent(attemptId)}`),
  );
}

export async function retry(id: string): Promise<Attempt> {
  return readAttempt(
    await json(`${servicePath(id)}/attempts`, {
      method: "POST",
      headers: await csrfHeaders(),
    }),
  );
}
