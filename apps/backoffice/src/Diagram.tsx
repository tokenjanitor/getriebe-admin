import { useId } from "react";

const bpmn = "http://www.omg.org/spec/BPMN/20100524/MODEL";
const bpmndi = "http://www.omg.org/spec/BPMN/20100524/DI";
const dc = "http://www.omg.org/spec/DD/20100524/DC";
const di = "http://www.omg.org/spec/DD/20100524/DI";

interface Point {
  x: number;
  y: number;
}

interface Shape extends Point {
  id: string;
  kind: string;
  label: string;
  width: number;
  height: number;
  expanded: boolean;
}

interface Edge {
  id: string;
  points: Point[];
  source: string;
  target: string;
}

export type DiagramState =
  | "open"
  | "completed"
  | "problem"
  | "waiting"
  | "withdrawn";

export function readDiagram(xml: string) {
  const document = new DOMParser().parseFromString(xml, "application/xml");
  const elements = new Map(
    [...document.getElementsByTagNameNS(bpmn, "*")].flatMap((model) => {
      const id = model.getAttribute("id");
      return id === null ? [] : [[id, model] as const];
    }),
  );
  const names = new Map(
    [...elements].flatMap(([id, model]) => {
      const name = model.getAttribute("name")?.trim();
      return name ? [[id, name] as const] : [];
    }),
  );
  const process = [...elements.values()].find(
    (element) => element.localName === "process",
  );
  const processName =
    process?.getAttribute("name")?.trim() ||
    process?.getAttribute("id") ||
    undefined;
  const targetNamespace =
    document.documentElement.getAttribute("targetNamespace");
  function modelRef(element: Element, attribute: string) {
    const raw = element.getAttribute(attribute) ?? "";
    const separator = raw.indexOf(":");
    if (separator < 0 || elements.has(raw)) return raw;
    const prefix = raw.slice(0, separator);
    return element.lookupNamespaceURI(prefix) === targetNamespace
      ? raw.slice(separator + 1)
      : raw;
  }
  const shapes: Shape[] = [];
  const edges: Edge[] = [];
  const plane = document.getElementsByTagNameNS(bpmndi, "BPMNPlane")[0];
  if (plane) {
    for (const element of plane.children) {
      const ref = modelRef(element, "bpmnElement");
      const model = elements.get(ref);
      if (!model) continue;
      if (element.localName === "BPMNShape") {
        const bounds = element.getElementsByTagNameNS(dc, "Bounds")[0];
        if (!bounds) continue;
        const x = numberAttribute(bounds, "x");
        const y = numberAttribute(bounds, "y");
        const width = numberAttribute(bounds, "width");
        const height = numberAttribute(bounds, "height");
        if (
          ![x, y, width, height].every(Number.isFinite) ||
          width <= 0 ||
          height <= 0
        )
          continue;
        shapes.push({
          id: ref,
          kind: model.localName,
          label: model.getAttribute("name") ?? "",
          x,
          y,
          width,
          height,
          expanded: element.getAttribute("isExpanded") === "true",
        });
      } else if (element.localName === "BPMNEdge") {
        const points = [...element.getElementsByTagNameNS(di, "waypoint")].map(
          (point) => ({
            x: numberAttribute(point, "x"),
            y: numberAttribute(point, "y"),
          }),
        );
        if (
          points.length < 2 ||
          !points.every(({ x, y }) => Number.isFinite(x) && Number.isFinite(y))
        )
          continue;
        edges.push({
          id: ref,
          points,
          source: modelRef(model, "sourceRef"),
          target: modelRef(model, "targetRef"),
        });
      }
    }
  }
  return { shapes, edges, names, processName };
}

function numberAttribute(element: Element, name: string) {
  const raw = element.getAttribute(name);
  return raw === null || raw === "" ? Number.NaN : Number(raw);
}

function labelLines(label: string, width: number) {
  const limit = Math.max(12, Math.floor(width / 6.8));
  const lines: string[] = [];
  let current = "";
  for (const word of label.split(/\s+/u)) {
    if (current && current.length + word.length + 1 > limit) {
      lines.push(current);
      current = word;
    } else {
      current = current ? `${current} ${word}` : word;
    }
  }
  if (current) lines.push(current);
  const visible = lines.slice(0, 3);
  if (lines.length > 3) visible[2] = `${visible[2]}…`;
  return visible;
}

function isContainer(shape: Shape) {
  return (
    shape.kind === "participant" ||
    shape.kind === "lane" ||
    (shape.kind === "subProcess" && shape.expanded)
  );
}

function DiagramNode({ shape }: { shape: Shape }) {
  const { kind, label, width, height } = shape;
  const event = /event$/iu.test(kind);
  const gateway = /gateway$/iu.test(kind);
  const container = isContainer(shape);
  const cx = width / 2;
  const cy = height / 2;
  const lines = labelLines(label, event || gateway ? 120 : width - 16);
  const startY = gateway
    ? -12 - (lines.length - 1) * 14
    : event
      ? height + 14
      : container
        ? 17
        : cy - (lines.length - 1) * 7;
  const radius = Math.min(cx, cy);
  const rows = lines.map((line, index) => ({ line, y: startY + index * 14 }));
  return (
    <>
      {event ? (
        <>
          <ellipse
            className={
              kind === "endEvent" ? "node-outline node-end" : "node-outline"
            }
            cx={cx}
            cy={cy}
            rx={cx}
            ry={cy}
          />
          {kind !== "startEvent" && kind !== "endEvent" && (
            <circle
              className="node-symbol"
              cx={cx}
              cy={cy}
              r={Math.max(0, radius - 4)}
            />
          )}
        </>
      ) : gateway ? (
        <>
          <polygon
            className="node-outline"
            points={`${cx},0 ${width},${cy} ${cx},${height} 0,${cy}`}
          />
          {kind === "parallelGateway" && (
            <path
              className="node-symbol"
              d={`M${cx - 8},${cy}h16 M${cx},${cy - 8}v16`}
            />
          )}
          {kind === "exclusiveGateway" && (
            <path
              className="node-symbol"
              d={`M${cx - 6},${cy - 6}l12,12 M${cx + 6},${cy - 6}l-12,12`}
            />
          )}
        </>
      ) : (
        <>
          <rect
            className="node-outline"
            width={width}
            height={height}
            rx={container ? 1 : 8}
          />
          {kind === "userTask" && (
            <path
              className="node-symbol"
              d="M14,19v-2a4,4 0 0 1 4,-4h4a4,4 0 0 1 4,4v2z M23,9a3,3 0 1 1 -6,0a3,3 0 1 1 6,0"
            />
          )}
          {kind === "serviceTask" && (
            <path
              className="node-symbol"
              d="M14,8h12v10H14z M17,5v3 M23,5v3 M17,18v3 M23,18v3 M18,13h4"
            />
          )}
        </>
      )}
      <text
        className={
          event || gateway ? "node-label detached-label" : "node-label"
        }
        x={container ? 10 : cx}
        y={startY}
        textAnchor={container ? "start" : "middle"}
        dominantBaseline="middle"
      >
        {rows.map(({ line, y }) => (
          <tspan key={y} x={container ? 10 : cx} y={y}>
            {line}
          </tspan>
        ))}
      </text>
    </>
  );
}

export function Diagram({
  diagram,
  states,
  selection,
  href,
  arrivedEdges,
}: {
  diagram: ReturnType<typeof readDiagram>;
  states: ReadonlyMap<string, DiagramState>;
  selection: string | undefined;
  href: (elementId: string) => string;
  arrivedEdges: ReadonlySet<string>;
}) {
  const id = useId();
  const { shapes, edges } = diagram;
  if (shapes.length === 0)
    return (
      <p className="empty">
        Diagram layout unavailable. Inspect the execution details below.
      </p>
    );
  const points = [
    ...shapes.flatMap(({ x, y, width, height }) => [
      { x, y },
      { x: x + width, y: y + height },
    ]),
    ...edges.flatMap((edge) => edge.points),
  ];
  const minX = Math.min(...points.map(({ x }) => x)) - 42;
  const minY = Math.min(...points.map(({ y }) => y)) - 50;
  const width = Math.max(...points.map(({ x }) => x)) - minX + 42;
  const height = Math.max(...points.map(({ y }) => y)) - minY + 58;
  return (
    <div className="diagram-frame">
      <svg
        className="diagram"
        viewBox={`${minX} ${minY} ${width} ${height}`}
        aria-labelledby={`${id}-title`}
      >
        <title id={`${id}-title`}>BPMN process diagram</title>
        <defs>
          <marker
            id={`${id}-arrow`}
            viewBox="0 0 8 8"
            refX="7"
            refY="4"
            markerWidth="7"
            markerHeight="7"
            orient="auto-start-reverse"
          >
            <path d="M0,0 L8,4 L0,8 Z" fill="context-stroke" />
          </marker>
        </defs>
        {shapes.filter(isContainer).map((shape) => (
          <g
            className="diagram-container"
            key={shape.id}
            transform={`translate(${shape.x},${shape.y})`}
          >
            <DiagramNode shape={shape} />
          </g>
        ))}
        {edges.map((edge) => (
          <polyline
            className={
              arrivedEdges.has(JSON.stringify([edge.source, edge.target]))
                ? "diagram-edge arrived"
                : "diagram-edge"
            }
            key={edge.id}
            points={edge.points.map(({ x, y }) => `${x},${y}`).join(" ")}
            markerEnd={`url(#${id}-arrow)`}
          />
        ))}
        {shapes
          .filter((shape) => !isContainer(shape))
          .map((shape) => {
            const state = states.get(shape.id);
            const label = shape.label || shape.id;
            const node = (
              <g key={shape.id} transform={`translate(${shape.x},${shape.y})`}>
                <DiagramNode shape={shape} />
              </g>
            );
            return state === undefined ? (
              <g className="diagram-node" key={shape.id}>
                {node}
              </g>
            ) : (
              <a
                className="diagram-node"
                key={shape.id}
                data-state={state}
                data-selected={selection === shape.id}
                href={href(shape.id)}
                aria-label={`${label}, ${state}`}
              >
                <title>{`${label} (${state})`}</title>
                {node}
              </a>
            );
          })}
      </svg>
    </div>
  );
}
