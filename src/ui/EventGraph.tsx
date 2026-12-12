import { useState } from "react";
import type { AnalysisResult, EventGraph as Graph, EventGraphNode } from "../core";
import { parsePrice2 } from "../core/price";
import { priceAxis } from "./price-axis";

function layout({ nodes, edges }: Graph, priceScale: number) {
  const outgoing = new Map(nodes.map(({ id }) => [id, [] as number[]]));
  const discovered = new Set<number>();
  for (const { from, to } of edges) {
    outgoing.get(from)?.push(to);
    // Core IDs follow BFS discovery order. Every non-root has an earlier parent.
    if (from < to) discovered.add(to);
  }

  const roots = nodes.filter(({ id }) => !discovered.has(id));
  const depth = new Map(roots.map(({ id }) => [id, 0]));
  const queue = roots.map(({ id }) => id);
  for (let index = 0; index < queue.length; index++) {
    const id = queue[index];
    for (const neighbor of outgoing.get(id) ?? []) {
      if (depth.has(neighbor)) continue;
      depth.set(neighbor, depth.get(id)! + 1);
      queue.push(neighbor);
    }
  }

  const levels = [...new Set(nodes.map(({ levelPrice }) => levelPrice))]
    .map((label) => ({ label, units: parsePrice2(label, priceScale)! }))
    .sort((a, b) => a.units > b.units ? -1 : a.units < b.units ? 1 : 0);
  const y = priceAxis(levels.map(({ units }) => units), 24, 181);
  const rows = new Map(levels.map(({ label, units }) => [label, y(units)]));
  const groups = new Map<string, number[]>();
  let widest = 1;
  let lastDepth = 0;
  for (const { id, levelPrice } of nodes) {
    const step = depth.get(id) ?? 0;
    const key = `${step}:${levelPrice}`;
    const group = groups.get(key) ?? [];
    group.push(id);
    groups.set(key, group);
    widest = Math.max(widest, group.length);
    lastDepth = Math.max(lastDepth, step);
  }

  const left = Math.max(54, Math.min(140, 13 + 7 * Math.max(0, ...levels.map(({ label }) => label.length))));
  const spacing = Math.max(38, widest * 13 + 6, 460 / (lastDepth + 1));
  const width = Math.ceil(left + spacing * (lastDepth + 1) + 12);
  const stepX = (step: number) => left + spacing * (step + 0.5);
  const points = new Map<number, { x: number; y: number }>();
  for (const { id, levelPrice } of nodes) {
    const step = depth.get(id) ?? 0;
    const group = groups.get(`${step}:${levelPrice}`)!;
    points.set(id, {
      x: stepX(step) + (group.indexOf(id) - (group.length - 1) / 2) * 13,
      y: rows.get(levelPrice)!,
    });
  }
  return { levels, rows, points, width, left, stepX, lastDepth };
}

function summary(node: EventGraphNode) {
  return `State ${node.id} at ${node.levelPrice}${node.terminal ? " · Terminal" : ""} · Entry ${node.entryStatus} · Position ${node.positionStatus} · Stop ${node.stopStatus} · Target ${node.tpStatus} · High ${node.visitedHigh ? "visited" : "unvisited"} · Low ${node.visitedLow ? "visited" : "unvisited"}`;
}

function GraphView({ graph, priceScale }: { graph: Graph; priceScale: number }) {
  const [selected, setSelected] = useState(graph.nodes[0]?.id);
  const [hovered, setHovered] = useState<number>();
  const active = graph.nodes.find(({ id }) => id === (hovered ?? selected));
  const { levels, rows, points, width, left, stepX, lastDepth } = layout(graph, priceScale);
  return (
    <>
      <div className="chart-scroll">
        <svg className="chart event-graph" viewBox={`0 0 ${width} 228`} style={{ minWidth: width }}
          role="group" aria-label="Reachable event graph">
          {levels.map(({ label }) => (
            <g key={label}>
              <text x={left - 8} y={rows.get(label)} textAnchor="end" dominantBaseline="middle">{label}</text>
              <line className="grid-line" x1={left} x2={width - 8} y1={rows.get(label)} y2={rows.get(label)} />
            </g>
          ))}
          {graph.edges.map(({ from, to }) => {
            const source = points.get(from)!;
            const target = points.get(to)!;
            return <line key={`${from}-${to}`} className={active?.id === from || active?.id === to ? "edge highlighted" : "edge"}
              x1={source.x} y1={source.y} x2={target.x} y2={target.y} />;
          })}
          {graph.nodes.map((node) => {
            const { x, y } = points.get(node.id)!;
            return (
              <circle key={node.id} data-testid="graph-node" role="button" tabIndex={0} aria-label={summary(node)}
                aria-pressed={selected === node.id} cx={x} cy={y} r="5"
                className={`graph-node${node.terminal ? " terminal" : ""}${active?.id === node.id ? " selected" : ""}`}
                onClick={() => setSelected(node.id)}
                onMouseEnter={() => setHovered(node.id)} onMouseLeave={() => setHovered(undefined)}
                onFocus={() => setHovered(node.id)} onBlur={() => setHovered(undefined)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    setSelected(node.id);
                  }
                }}>
                <title>{summary(node)}</title>
              </circle>
            );
          })}
          {Array.from({ length: lastDepth + 1 }, (_, step) => (
            <text key={step} x={stepX(step)} y="201" textAnchor="middle">{step}</text>
          ))}
          <text x={(left + width) / 2} y="220" textAnchor="middle">event steps</text>
        </svg>
      </div>
      <p className="graph-summary" aria-live="polite">{active ? summary(active) : "No reachable states."}</p>
    </>
  );
}

export function EventGraph({ result, priceScale }: { result: AnalysisResult; priceScale: number }) {
  return (
    <section className="event-section" aria-label="Event graph">
      <div className="graph-heading">
        <h3>Event graph</h3>
        {result.eventGraph && <span className="graph-legend"><i />Terminal state</span>}
      </div>
      {result.eventGraph ? <GraphView graph={result.eventGraph} priceScale={priceScale} /> : (
        <p className="muted">Graph unavailable. {result.searchStats.visitedStates} visited states · {result.searchStats.terminalStates} terminal states.</p>
      )}
    </section>
  );
}
