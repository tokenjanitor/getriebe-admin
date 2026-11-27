export interface TaskSummary {
  readonly id: string;
  readonly instanceId: string;
  readonly modelId: string;
  readonly versionId: string;
  readonly bpmnElementId: string;
  readonly state: string;
  readonly createdAt: string;
  readonly actions: readonly string[];
  readonly assignee?: { readonly id: string; readonly displayName?: string };
  readonly role?: { readonly key: string; readonly name?: string };
}

export interface TaskPage {
  readonly items: readonly TaskSummary[];
  readonly nextCursor?: string;
}

export interface WorklistQuery {
  readonly cursor?: string;
  readonly limit?: number;
  readonly roleKey?: string;
  readonly instanceId?: string;
}

export type FailureKind =
  | "unauthenticated"
  | "forbidden"
  | "conflict"
  | "http"
  | "invalid-response";

export class GetriebeError extends Error {
  readonly kind: FailureKind;
  readonly status: number | undefined;
  readonly problemType: string | undefined;
  constructor(
    kind: FailureKind,
    message: string,
    status?: number,
    problemType?: string,
  ) {
    super(message);
    this.name = "GetriebeError";
    this.kind = kind;
    this.status = status;
    this.problemType = problemType;
  }
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function task(value: unknown): TaskSummary {
  if (
    !record(value) ||
    ![
      value.id,
      value.instanceId,
      value.modelId,
      value.versionId,
      value.bpmnElementId,
      value.state,
      value.createdAt,
    ].every((v) => typeof v === "string") ||
    !Array.isArray(value.actions) ||
    !value.actions.every((v: unknown) => typeof v === "string") ||
    (value.assignee !== undefined &&
      (!record(value.assignee) || typeof value.assignee.id !== "string")) ||
    (value.role !== undefined &&
      (!record(value.role) || typeof value.role.key !== "string"))
  ) {
    throw new GetriebeError("invalid-response", "Invalid task response");
  }
  return value as unknown as TaskSummary;
}

export interface GetriebeClient {
  login(username: string, password: string): Promise<void>;
  logout(): Promise<void>;
  worklist(query?: WorklistQuery): Promise<TaskPage>;
  claim(taskId: string): Promise<TaskSummary>;
  release(taskId: string): Promise<TaskSummary>;
}

/** Browser client for a Getriebe API routed through this page's origin. */
export function createGetriebeClient(
  options: { readonly fetch?: typeof fetch; readonly apiPath?: string } = {},
): GetriebeClient {
  const fetcher = options.fetch ?? globalThis.fetch.bind(globalThis);
  const base = options.apiPath ?? "/api/v1";
  if (
    !base.startsWith("/") ||
    base.startsWith("//") ||
    base.includes("\\") ||
    base.includes("?") ||
    base.includes("#")
  )
    throw new TypeError("apiPath must be a same-origin absolute path");
  const path = base.replace(/\/$/, "");
  async function request(
    endpoint: string,
    init: RequestInit = {},
  ): Promise<unknown> {
    const response = await fetcher(`${path}${endpoint}`, {
      ...init,
      credentials: "same-origin",
    });
    if (!response.ok) {
      let problem: unknown;
      try {
        problem = await response.json();
      } catch {
        problem = undefined;
      }
      const kind =
        response.status === 401
          ? "unauthenticated"
          : response.status === 403
            ? "forbidden"
            : response.status === 409
              ? "conflict"
              : "http";
      const type =
        record(problem) && typeof problem.type === "string"
          ? problem.type
          : undefined;
      throw new GetriebeError(
        kind,
        `Getriebe request failed (${response.status})`,
        response.status,
        type,
      );
    }
    if (response.status === 204) return undefined;
    try {
      return (await response.json()) as unknown;
    } catch {
      throw new GetriebeError("invalid-response", "Invalid JSON response");
    }
  }
  async function csrf(): Promise<string> {
    const value = await request("/session/csrf");
    if (!record(value) || typeof value.csrfToken !== "string")
      throw new GetriebeError("invalid-response", "Invalid CSRF response");
    return value.csrfToken;
  }
  async function post(endpoint: string, body?: unknown): Promise<unknown> {
    const token = await csrf();
    return request(endpoint, {
      method: "POST",
      headers: {
        "X-CSRF-Token": token,
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  }
  return {
    async login(username, password) {
      await post("/login", { username, password });
    },
    async logout() {
      await post("/logout");
    },
    async worklist(query = {}) {
      const params = new URLSearchParams();
      for (const [key, value] of Object.entries(query))
        if (value !== undefined) params.set(key, String(value));
      const suffix = params.size === 0 ? "" : `?${params}`;
      const value = await request(`/worklist${suffix}`);
      if (
        !record(value) ||
        !Array.isArray(value.items) ||
        (value.nextCursor !== undefined && typeof value.nextCursor !== "string")
      )
        throw new GetriebeError(
          "invalid-response",
          "Invalid worklist response",
        );
      return {
        items: value.items.map(task),
        ...(typeof value.nextCursor === "string"
          ? { nextCursor: value.nextCursor }
          : {}),
      };
    },
    async claim(taskId) {
      return task(await post(`/tasks/${encodeURIComponent(taskId)}/claim`));
    },
    async release(taskId) {
      return task(await post(`/tasks/${encodeURIComponent(taskId)}/release`));
    },
  };
}
