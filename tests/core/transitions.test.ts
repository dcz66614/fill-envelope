import { describe, expect, it } from "vitest";
import { criticalLevelsFor, positionGridFor } from "../../src/core/critical-levels";
import { processOpen, processSegment } from "../../src/core/transitions";
import type { ParsedRequest, ParsedScenario } from "../../src/core/types";

function setup(scenario: ParsedScenario, open = 100n) {
  const request: ParsedRequest = {
    bar: { id: "BAR", open, high: 110n, low: 90n, close: 100n, priceScale: 1 },
    scenario,
  };
  const levels = positionGridFor(criticalLevelsFor(request)!);
  const openings = processOpen(request, levels);
  const walk = (...turns: bigint[]) => {
    let { state, events } = openings[0];
    events = [...events];
    for (const price of turns) {
      const target = levels.prices2.indexOf(2n * price);
      expect(target).toBeGreaterThanOrEqual(0);
      while (state.levelIndex !== target) {
        const nextIndex = state.levelIndex + (state.levelIndex < target ? 1 : -1);
        const next = processSegment(request, levels, state, nextIndex);
        state = next.state;
        events.push(...next.events);
      }
    }
    return { state, events };
  };
  return { openings, walk };
}

function pending(
  entry: Extract<ParsedScenario, { kind: "PENDING_ENTRY" }>["entry"],
  bracket: ParsedScenario["bracket"] = {},
): ParsedScenario {
  return { kind: "PENDING_ENTRY", entry, bracket };
}

const order = { id: "ENTRY", quantity: 1n };

describe("Open processing", () => {
  it.each(["BUY", "SELL"] as const)("fills %s MARKET at Open", side => {
    const { walk } = setup(pending({ ...order, type: "MARKET", side, triggerPrice: null }), 103n);
    expect(walk()).toMatchObject({
      state: { entryStatus: "FILLED", positionStatus: "OPEN", entryPriceUnits: 103n },
      events: [{ type: "ENTRY_FILLED", orderId: "ENTRY", price: "103" }],
    });
  });

  it.each([
    ["STOP", "BUY", 102n, 105n], ["STOP", "SELL", 98n, 95n],
    ["LIMIT", "BUY", 100n, 98n], ["LIMIT", "SELL", 100n, 102n],
    ["STOP", "BUY", 88n, 100n], ["LIMIT", "SELL", 88n, 100n],
    ["STOP", "SELL", 112n, 100n], ["LIMIT", "BUY", 112n, 100n],
    ["STOP", "BUY", 100n, 100n], ["LIMIT", "SELL", 100n, 100n],
  ] as const)("fills %s %s threshold %s at Open %s", (type, side, triggerPrice, open) => {
    const { walk } = setup(pending({ ...order, type, side, triggerPrice }), open);
    expect(walk().events).toEqual([{ type: "ENTRY_FILLED", orderId: "ENTRY", price: String(open) }]);
  });

  it("runs newly activated bracket gap rules after a gapped entry", () => {
    const { walk } = setup(pending(
      { ...order, type: "STOP", side: "BUY", triggerPrice: 101n },
      { stopPrice: 98n, takeProfitPrice: 104n },
    ), 105n);
    expect(walk().events).toEqual([
      { type: "ENTRY_FILLED", orderId: "ENTRY", price: "105" },
      { type: "TAKE_PROFIT_FILLED", orderId: "TAKE_PROFIT", price: "105" },
      { type: "STOP_CANCELLED", orderId: "STOP", price: "105" },
    ]);
  });

  it("enumerates both legal OCO outcomes if both exits qualify at Open", () => {
    const { openings } = setup(pending(
      { ...order, type: "MARKET", side: "BUY", triggerPrice: null },
      { stopPrice: 102n, takeProfitPrice: 98n },
    ));
    expect(openings.map(({ state, events }) => ({
      kind: state.exitKind, pnlPrices: [state.entryPriceUnits, state.exitPriceUnits],
      stages: events.map(event => event.type),
    }))).toEqual([
      { kind: "STOP", pnlPrices: [100n, 100n], stages: ["ENTRY_FILLED", "STOP_FILLED", "TAKE_PROFIT_CANCELLED"] },
      { kind: "TAKE_PROFIT", pnlPrices: [100n, 100n], stages: ["ENTRY_FILLED", "TAKE_PROFIT_FILLED", "STOP_CANCELLED"] },
    ]);
  });
});

describe("segment processing", () => {
  it.each([
    ["STOP", "BUY", 102n, 90n, 110n], ["STOP", "SELL", 98n, 110n, 90n],
    ["LIMIT", "BUY", 98n, 110n, 90n], ["LIMIT", "SELL", 102n, 90n, 110n],
  ] as const)("fills %s %s only after crossing %s in the triggering direction", (type, side, triggerPrice, away, toward) => {
    const { walk } = setup(pending({ ...order, type, side, triggerPrice }));
    expect(walk(away).state.entryStatus).toBe("PENDING");
    expect(walk(away, toward, away, toward).events)
      .toEqual([{ type: "ENTRY_FILLED", orderId: "ENTRY", price: String(triggerPrice) }]);
  });

  it("ignores a pre-entry crossing and fills the stop on a later crossing", () => {
    const { walk } = setup(pending(
      { ...order, type: "STOP", side: "BUY", triggerPrice: 102n },
      { stopPrice: 99n, takeProfitPrice: 104n },
    ));
    expect(walk(99n)).toMatchObject({ state: { stopStatus: "INACTIVE", tpStatus: "INACTIVE" }, events: [] });
    expect(walk(99n, 102n)).toMatchObject({ state: { stopStatus: "ACTIVE", tpStatus: "ACTIVE" } });
    expect(walk(99n, 102n, 99n, 110n)).toMatchObject({
      state: { positionStatus: "CLOSED", stopStatus: "FILLED", tpStatus: "CANCELLED", exitPriceUnits: 99n },
      events: [
        { type: "ENTRY_FILLED", orderId: "ENTRY", price: "102" },
        { type: "STOP_FILLED", orderId: "STOP", price: "99" },
        { type: "TAKE_PROFIT_CANCELLED", orderId: "TAKE_PROFIT", price: "99" },
      ],
    });
  });

  it.each([["BUY", 102n, 99n, 90n], ["SELL", 98n, 101n, 110n]] as const)(
    "fills newly activated %s take-profit on the same arrival and cancels the stop",
    (side, triggerPrice, stopPrice, next) => {
      const { walk } = setup(pending(
        { ...order, type: "STOP", side, triggerPrice },
        { stopPrice, takeProfitPrice: triggerPrice },
      ));
      const result = walk(triggerPrice, next);
      expect(result.state).toMatchObject({ positionStatus: "CLOSED", stopStatus: "CANCELLED", tpStatus: "FILLED" });
      expect(result.events).toEqual([
        { type: "ENTRY_FILLED", orderId: "ENTRY", price: String(triggerPrice) },
        { type: "TAKE_PROFIT_FILLED", orderId: "TAKE_PROFIT", price: String(triggerPrice) },
        { type: "STOP_CANCELLED", orderId: "STOP", price: String(triggerPrice) },
      ]);
    },
  );

  it("does not apply an intrabar gap fill when activation lands beyond a bracket threshold", () => {
    const { walk } = setup(pending(
      { ...order, type: "STOP", side: "BUY", triggerPrice: 104n },
      { takeProfitPrice: 102n },
    ));
    expect(walk(110n).state.tpStatus).toBe("ACTIVE");
    expect(walk(110n, 90n, 110n).state.exitPriceUnits).toBe(102n);
  });
});
