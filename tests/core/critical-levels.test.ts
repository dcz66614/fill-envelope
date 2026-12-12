import { describe, expect, it } from "vitest";
import { buildCriticalLevels, criticalLevelsFor } from "../../src/core/critical-levels";
import type { ParsedRequest } from "../../src/core/types";

const bar = { id: "BAR", open: 100n, high: 105n, low: 95n, close: 100n, priceScale: 1 };

describe("critical levels", () => {
  it("deduplicates coincident OHLC and order prices and sorts numeric BigInt values", () => {
    const request: ParsedRequest = {
      bar,
      scenario: {
        kind: "PENDING_ENTRY",
        entry: { id: "E", side: "BUY", type: "STOP", triggerPrice: 102n, quantity: 1n },
        bracket: { stopPrice: 99n, takeProfitPrice: 105n },
      },
    };
    expect(criticalLevelsFor(request)).toMatchObject({
      prices: [95n, 99n, 100n, 102n, 105n],
      highIndex: 4, lowIndex: 0, openIndex: 2, closeIndex: 2,
    });
  });

  it("excludes out-of-range entry and bracket thresholds and preserves boundary levels", () => {
    expect(criticalLevelsFor({
      bar,
      scenario: {
        kind: "PENDING_ENTRY",
        entry: { id: "E", side: "BUY", type: "LIMIT", triggerPrice: 90n, quantity: 1n },
        bracket: { stopPrice: 80n, takeProfitPrice: 120n },
      },
    })?.prices).toEqual([95n, 100n, 105n]);
  });

  it("connects only adjacent levels in both directions and visits up first", () => {
    expect(buildCriticalLevels(bar, [102n, 99n, 104n])?.neighbors).toEqual([
      [1], [2, 0], [3, 1], [4, 2], [5, 3], [4],
    ]);
  });

  it("builds a single node without moves for a flat bar", () => {
    expect(buildCriticalLevels({ ...bar, high: 100n, low: 100n }, [])).toEqual({
      prices: [100n], neighbors: [[]], openIndex: 0, highIndex: 0, lowIndex: 0, closeIndex: 0,
    });
  });

  it("accepts seven unique in-range prices and rejects eight", () => {
    const distinctBar = { ...bar, close: 101n };
    expect(buildCriticalLevels(distinctBar, [97n, 102n, 103n])?.prices)
      .toEqual([95n, 97n, 100n, 101n, 102n, 103n, 105n]);
    expect(buildCriticalLevels(distinctBar, [97n, 102n, 103n, 104n])).toBeNull();
  });
});
