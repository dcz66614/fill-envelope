import type { AnalyzeRequest, OrderSide, OrderType, PositionSide } from "../core";

type Scenario = AnalyzeRequest["scenario"];

export function OrderEditor({ value, onChange }: { value: Scenario; onChange: (scenario: Scenario) => void }) {
  const bracket = value.bracket ?? {};
  const active = value.kind === "ACTIVE_POSITION";
  const order = active ? value.position : value.entry;

  function changeKind(kind: Scenario["kind"]) {
    const { quantity } = order;
    if (kind === "ACTIVE_POSITION") {
      onChange({ kind, position: { id: "POSITION-1", side: "LONG", quantity, entryPrice: "" }, bracket });
    } else {
      onChange({ kind, entry: { id: "ENTRY-1", side: "BUY", quantity, type: "MARKET" }, bracket });
    }
  }

  function changeEntryType(type: OrderType) {
    if (value.kind !== "PENDING_ENTRY") return;
    const { id, side, quantity, triggerPrice } = value.entry;
    const base = { id, side, quantity, type };
    const entry = type === "MARKET" ? { ...base, type } : { ...base, type, triggerPrice: triggerPrice ?? "" };
    onChange({ ...value, entry });
  }

  function changeBracket(field: "stopPrice" | "takeProfitPrice", price: string) {
    const nextBracket = { ...bracket };
    if (price === "") delete nextBracket[field];
    else nextBracket[field] = price;
    const next: Scenario = { ...value, bracket: nextBracket };
    if (Object.keys(nextBracket).length === 0) delete next.bracket;
    onChange(next);
  }

  return (
    <>
      <fieldset>
        <legend>Order setup</legend>
        <div className="field-grid">
          <label className="wide-field">
            Scenario
            <select value={value.kind} onChange={(event) => changeKind(event.target.value as Scenario["kind"])}>
              <option value="ACTIVE_POSITION">Active position</option>
              <option value="PENDING_ENTRY">Pending entry</option>
            </select>
          </label>
          {active ? (
            <label>
              Side
              <select value={value.position.side} onChange={(event) => onChange({
                ...value, position: { ...value.position, side: event.target.value as PositionSide },
              })}>
                <option value="LONG">Long</option>
                <option value="SHORT">Short</option>
              </select>
            </label>
          ) : (
            <label>
              Side
              <select value={value.entry.side} onChange={(event) => onChange({
                ...value, entry: { ...value.entry, side: event.target.value as OrderSide },
              })}>
                <option value="BUY">Buy</option>
                <option value="SELL">Sell</option>
              </select>
            </label>
          )}
          <label>
            Quantity
            <input inputMode="numeric" value={order.quantity} onChange={(event) => {
              const { value: quantity } = event.target;
              onChange(active
                ? { ...value, position: { ...value.position, quantity } }
                : { ...value, entry: { ...value.entry, quantity } });
            }} />
          </label>
          {active ? (
            <label className="wide-field">
              Entry price
              <input inputMode="decimal" value={value.position.entryPrice} onChange={(event) => onChange({
                ...value, position: { ...value.position, entryPrice: event.target.value },
              })} />
            </label>
          ) : (
            <>
              <label className="wide-field">
                Entry type
                <select value={value.entry.type} onChange={(event) => changeEntryType(event.target.value as OrderType)}>
                  <option value="MARKET">Market</option>
                  <option value="LIMIT">Limit</option>
                  <option value="STOP">Stop</option>
                </select>
              </label>
              {value.entry.type !== "MARKET" && (
                <label className="wide-field">
                  Trigger price
                  <input inputMode="decimal" value={value.entry.triggerPrice} onChange={(event) => {
                    if (value.entry.type !== "MARKET") {
                      onChange({ ...value, entry: { ...value.entry, triggerPrice: event.target.value } });
                    }
                  }} />
                </label>
              )}
            </>
          )}
        </div>
      </fieldset>
      <fieldset>
        <legend>Bracket (optional)</legend>
        <div className="field-grid">
          <label>
            Stop price
            <input inputMode="decimal" value={bracket.stopPrice ?? ""} onChange={(event) => changeBracket("stopPrice", event.target.value)} />
          </label>
          <label>
            Take-profit price
            <input inputMode="decimal" value={bracket.takeProfitPrice ?? ""} onChange={(event) => changeBracket("takeProfitPrice", event.target.value)} />
          </label>
        </div>
      </fieldset>
    </>
  );
}
