import type { AnalyzeRequest } from "../core";
import { parsePrice } from "../core/price";
import { priceAxis } from "./price-axis";

export function CandleView({ bar, scenario }: Pick<AnalyzeRequest, "bar" | "scenario">) {
  const { priceScale } = bar;
  const open = parsePrice(bar.open, priceScale);
  const high = parsePrice(bar.high, priceScale);
  const low = parsePrice(bar.low, priceScale);
  const close = parsePrice(bar.close, priceScale);
  if (open === null || high === null || low === null || close === null
      || low <= 0n || low > open || low > close || high < open || high < close) {
    return <p className="muted">Enter a valid OHLC bar to draw the candle.</p>;
  }

  const base = [
    { label: "O", value: bar.open, units: open, order: false },
    { label: "H", value: bar.high, units: high, order: false },
    { label: "L", value: bar.low, units: low, order: false },
    { label: "C", value: bar.close, units: close, order: false },
  ];
  const entry = scenario.kind === "ACTIVE_POSITION" ? scenario.position.entryPrice : scenario.entry.triggerPrice;
  const orders = [
    ["Entry", entry],
    ["Stop", scenario.bracket?.stopPrice],
    ["Target", scenario.bracket?.takeProfitPrice],
  ].flatMap(([label, value]) => {
    const units = parsePrice(value, priceScale);
    return units !== null && units > 0n && label && value ? [{ label, value, units, order: true }] : [];
  });
  const thresholds = [...base, ...orders].sort((a, b) => a.units < b.units ? 1 : a.units > b.units ? -1 : 0);
  const y = priceAxis(thresholds.map(({ units }) => units), 26, 206);
  const rising = close >= open;
  let lastLabel = 6;

  return (
    <svg className="chart candle" viewBox="0 0 480 244" role="img" aria-label="OHLC candle and order thresholds">
      {thresholds.map(({ label, value, units, order }, index) => {
        const position = y(units);
        const labelY = Math.max(lastLabel + 18, Math.min(position, 222 - (thresholds.length - 1 - index) * 18));
        lastLabel = labelY;
        return (
          <g key={label} className={order ? "order-threshold" : "bar-threshold"}>
            <path d={`M16 ${position} H330 L350 ${labelY} H357`} />
            <text x="365" y={labelY} dominantBaseline="middle">{label} {value}</text>
            <title>{label} {value}</title>
          </g>
        );
      })}
      <g className={rising ? "candle-up" : "candle-down"}>
        <line x1="149" x2="149" y1={y(high)} y2={y(low)} strokeWidth="2" />
        <rect x="125" y={Math.min(y(open), y(close)) - (open === close ? 1 : 0)}
          width="48" height={open === close ? 2 : Math.max(1, Math.abs(y(open) - y(close)))} />
      </g>
    </svg>
  );
}
