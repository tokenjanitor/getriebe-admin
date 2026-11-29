export interface ActivityFilters {
  readonly versionId: string;
  readonly bpmnElementId: string;
  readonly kind: string;
  readonly state: string;
  readonly age: string;
  readonly asOf: string;
}

export type Route =
  | { readonly view: "dashboard" | "problems" }
  | {
      readonly view: "instances";
      readonly modelId: string;
      readonly status: string;
    }
  | { readonly view: "activities"; readonly filters: ActivityFilters }
  | {
      readonly view: "instance";
      readonly id: string;
      readonly element: string;
      readonly execution: string;
    };

export function readRoute(hash: string): Route {
  const [path = "", search = ""] = hash.slice(2).split("?", 2);
  const query = new URLSearchParams(search);
  const value = (key: string) => query.get(key) ?? "";
  if (path === "instances")
    return {
      view: "instances",
      modelId: value("modelId"),
      status: value("status"),
    };
  if (path === "problems") return { view: "problems" };
  if (path === "activities") {
    return {
      view: "activities",
      filters: {
        versionId: value("versionId"),
        bpmnElementId: value("bpmnElementId"),
        kind: value("kind"),
        state: value("state"),
        age: value("age"),
        asOf: value("asOf"),
      },
    };
  }
  if (path.startsWith("instances/") && path.length > "instances/".length) {
    try {
      return {
        view: "instance",
        id: decodeURIComponent(path.slice("instances/".length)),
        element: value("element"),
        execution: value("execution"),
      };
    } catch {
      return { view: "instances", modelId: "", status: "" };
    }
  }
  return { view: "dashboard" };
}

export function href(
  path: string,
  query: Readonly<Record<string, string | undefined>> = {},
) {
  const values = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value) values.set(key, value);
  }
  const search = values.toString();
  return search ? `#/${path}?${search}` : `#/${path}`;
}

export function instanceHref(id: string, element?: string, execution?: string) {
  return href(`instances/${encodeURIComponent(id)}`, { element, execution });
}
