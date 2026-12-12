import type { OHLCBar } from "../core";

export type BarFields = Omit<OHLCBar, "priceScale"> & { priceScale: string };

const fields = [
  ["id", "Bar ID"],
  ["open", "Open"],
  ["high", "High"],
  ["low", "Low"],
  ["close", "Close"],
  ["priceScale", "Price scale"],
] as const;

export function BarInput({ value, onChange }: { value: BarFields; onChange: (bar: BarFields) => void }) {
  return (
    <fieldset className="bar-fields">
      <legend>OHLC bar</legend>
      <div className="field-grid">
        {fields.map(([field, label]) => (
          <label key={field} className={field === "id" ? "wide-field" : undefined}>
            {label}
            <input
              value={value[field]}
              inputMode={field === "id" ? "text" : field === "priceScale" ? "numeric" : "decimal"}
              onChange={(event) => onChange({ ...value, [field]: event.target.value })}
            />
          </label>
        ))}
      </div>
    </fieldset>
  );
}
