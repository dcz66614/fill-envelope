import { useId, useState } from "react";
import type { AnalysisResult, Witness } from "../core";
import { parsePrice2 } from "../core/price";
import { priceAxis } from "./price-axis";

const paths = ["Worst", "Best", "P1", "P2"] as const;

function WitnessChart({ witness, priceScale, selected, onSelect }: {
  witness: Witness;
  priceScale: number;
  selected: number | undefined;
  onSelect: (index: number) => void;
}) {
  const { levelPath, events } = witness;
  const units = levelPath.map((price) => parsePrice2(price, priceScale)!);
  const width = Math.max(430, levelPath.length * 30 + 80);
  const unitsByLabel = new Map(levelPath.map((label, i) => [label, units[i]]));
  const labels = [...unitsByLabel.keys()].sort((a, b) => {
    const difference = unitsByLabel.get(b)! - unitsByLabel.get(a)!;
    return difference > 0n ? 1 : difference < 0n ? -1 : 0;
  });
  const left = Math.max(54, Math.min(140, 13 + 7 * Math.max(0, ...labels.map((label) => label.length))));
  const x = (index: number) => left + index * (width - left - 20) / Math.max(1, levelPath.length - 1);
  const y = priceAxis(units, 24, 149);
  return (
    <div className="chart-scroll">
      <svg className="chart witness-chart" viewBox={`0 0 ${width} 193`} style={{ minWidth: 330, maxHeight: 250 }}
        role="group" aria-label="Witness price path">
        {labels.map((price) => {
          const position = y(unitsByLabel.get(price)!);
          return (
            <g key={price}>
              <text x={left - 8} y={position} textAnchor="end" dominantBaseline="middle">{price}</text>
              <line className="grid-line" x1={left} x2={width - 8} y1={position} y2={position} />
            </g>
          );
        })}
        <polyline className="witness-line" points={units.map((price, index) => `${x(index)},${y(price)}`).join(" ")} />
        {units.map((price, index) => (
          <g key={index}>
            <circle cx={x(index)} cy={y(price)} r="2.5" className="witness-point" />
            <text x={x(index)} y="168" textAnchor="middle">{index}</text>
          </g>
        ))}
        {events.map(({ type, orderId, price, step }, index) => (type.endsWith("_FILLED") || selected === index) && (
          <circle key={index} cx={x(step)} cy={y(units[step])} r={selected === index ? 8 : 5}
            className={selected === index ? "fill-marker selected" : "fill-marker"} onClick={() => onSelect(index)}>
            <title>{type} · {orderId} · {price}</title>
          </circle>
        ))}
        <text x={(left + width) / 2} y="188" textAnchor="middle">event step</text>
      </svg>
    </div>
  );
}

export function WitnessPanel({ result, priceScale }: { result: AnalysisResult; priceScale: number }) {
  const [path, setPath] = useState(0);
  const [selected, setSelected] = useState<number>();
  const tabsId = useId();
  const { worstWitness, bestWitness, canonicalPaths } = result;
  const witness = [worstWitness, bestWitness, canonicalPaths.openHighLowClose, canonicalPaths.openLowHighClose][path];

  function selectPath(index: number) {
    setPath(index);
    setSelected(undefined);
  }

  if (result.analysisStatus !== "COMPLETE") return <p className="muted">Witnesses are available after a complete analysis.</p>;

  return (
    <>
      <div className="path-tabs" role="tablist" aria-label="Witness paths">
        {paths.map((name, index) => (
          <button key={name} type="button" role="tab" id={`${tabsId}-tab-${index}`} aria-controls={`${tabsId}-panel`}
            aria-selected={path === index} tabIndex={path === index ? 0 : -1} onClick={() => selectPath(index)}
            onKeyDown={(event) => {
              let next = index;
              if (event.key === "ArrowRight") next = (index + 1) % paths.length;
              else if (event.key === "ArrowLeft") next = (index + paths.length - 1) % paths.length;
              else if (event.key === "Home") next = 0;
              else if (event.key === "End") next = paths.length - 1;
              else return;
              event.preventDefault();
              selectPath(next);
              document.getElementById(`${tabsId}-tab-${next}`)?.focus();
            }}>
            {name}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`${tabsId}-panel`} aria-labelledby={`${tabsId}-tab-${path}`}>
        {(path === 2 || path === 3) && (
          <p className="muted canonical-description">
            {path === 2 ? "Open → High → Low → Close" : "Open → Low → High → Close"}
            {" · Gross P&L "}
            {path === 2 ? canonicalPaths.openHighLowClose.terminalPnl : canonicalPaths.openLowHighClose.terminalPnl}
          </p>
        )}
        <ol className="price-sequence" aria-label="Witness price sequence">
          {witness.priceSequence.map((price, index) => <li key={index}>{price}</li>)}
        </ol>
        <div className="witness-layout">
          <WitnessChart witness={witness} priceScale={priceScale} selected={selected} onSelect={setSelected} />
          <div>
            <h3>Order events</h3>
            {witness.events.length > 0 ? (
              <ol className="event-list">
                {witness.events.map((event, index) => (
                  <li key={index}>
                    <button type="button" aria-pressed={selected === index} onClick={() => setSelected(index)}>
                      <strong>{event.type}</strong>
                      <span>{event.orderId} @ {event.price}</span>
                    </button>
                  </li>
                ))}
              </ol>
            ) : <p className="muted">No order events on this path.</p>}
          </div>
        </div>
        <details className="level-path">
          <summary>Full level path</summary>
          <p>{witness.levelPath.join(" → ")}</p>
        </details>
      </div>
    </>
  );
}
