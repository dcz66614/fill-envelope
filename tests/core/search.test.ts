import { describe, expect, it } from "vitest";
import feA from "../../fixtures/presets/FE-A.json";
import feB from "../../fixtures/presets/FE-B.json";
import feC from "../../fixtures/presets/FE-C.json";
import feD from "../../fixtures/presets/FE-D.json";
import feE from "../../fixtures/presets/FE-E.json";
import feF from "../../fixtures/presets/FE-F.json";
import { criticalLevelsFor, positionGridFor, type PositionGrid } from "../../src/core/critical-levels";
import { analyzeEnvelopeInternal, summarizeTerminal } from "../../src/core/envelope";
import { analyzeEnvelope } from "../../src/core";
import { formatPrice2, parsePrice2 } from "../../src/core/price";
import { searchStates, type CompleteSearch } from "../../src/core/search";
import { processOpen, processSegment } from "../../src/core/transitions";
import type { FillEvent, ParsedRequest, Witness } from "../../src/core/types";
import { validateRequest } from "../../src/core/validate";

const cases = [
  ["FE-A", feA, "-3", "3", "AMBIGUOUS"],
  ["FE-B", feB, "-3", "3", "AMBIGUOUS"],
  ["FE-C", feC, "-3", "2", "AMBIGUOUS"],
  ["FE-D", feD, "-3", "2", "AMBIGUOUS"],
  ["FE-E", feE, "-4", "-4", "DETERMINATE"],
  ["FE-F", feF, "0", "0", "DETERMINATE"],
] as const;

function setup(input: unknown): { request: ParsedRequest; levels: PositionGrid; search: CompleteSearch } {
  const request = validateRequest(input).parsed!;
  const levels = positionGridFor(criticalLevelsFor(request)!);
  const search = searchStates(request, levels);
  expect(search.status).toBe("COMPLETE");
  if (search.status !== "COMPLETE") throw new Error("Search exceeded the test budget.");
  return { request, levels, search };
}

function replay(request: ParsedRequest, levels: PositionGrid, witness: Witness, canonical = false) {
  expect(parsePrice2(witness.levelPath[0], request.bar.priceScale)).toBe(request.bar.open * 2n);
  const openings = processOpen(request, levels);
  const start = openings.find(({ events }) =>
    JSON.stringify(events.map(event => ({ ...event, step: 0 }))) === JSON.stringify(witness.events.slice(0, events.length)));
  expect(start).toBeDefined();
  let state = start!.state;
  const events: FillEvent[] = start!.events.map(event => ({ ...event, step: 0 }));
  for (const [offset, level] of witness.levelPath.slice(1).entries()) {
    const price = parsePrice2(level, request.bar.priceScale);
    expect(price).not.toBeNull();
    const index = levels.prices2.indexOf(price!);
    expect(index).toBeGreaterThanOrEqual(0);
    expect(Math.abs(state.levelIndex - index)).toBe(canonical ? 2 : 1);
    const next = processSegment(request, levels, state, index);
    state = next.state;
    events.push(...next.events.map(event => ({ ...event, step: offset + 1 })));
  }
  expect(events).toEqual(witness.events);
  expect(state).toMatchObject({ visitedHigh: true, visitedLow: true, levelIndex: levels.closeIndex });
  return summarizeTerminal(request, state).signature;
}

describe("reachability and envelopes", () => {
  it.each(cases)("%s returns its expected envelope and terminal outcome", (_name, fixture, min, max, outcome) => {
    const result = analyzeEnvelope(fixture);
    expect(result).toMatchObject({
      analysisStatus: "COMPLETE",
      modelOutcome: outcome,
      actualFillTruth: "UNKNOWN_FROM_OHLC",
      envelope: { terminalGrossPnlMin: min, terminalGrossPnlMax: max },
    });
    if (outcome === "DETERMINATE") expect(result.terminals).toHaveLength(1);
  });

  it("finds the FE-C stop outcome beyond both canonical paths and retains each replay step", () => {
    const result = analyzeEnvelope(feC);
    const canonicalLevelPath = ["100", "102", "104", "105", "104", "102", "100", "99", "95", "99", "100"];
    expect(result.bestWitness.levelPath).toEqual([
      "100", "101", "102", "103", "104", "104.5", "105", "104.5", "104", "103", "102",
      "101", "100", "99.5", "99", "97", "95", "97", "99", "99.5", "100",
    ]);
    expect(result.worstWitness.levelPath).toEqual([
      "100", "101", "102", "101", "100", "99.5", "99", "97", "95", "97", "99", "99.5", "100",
      "101", "102", "103", "104", "104.5", "105", "104.5", "104", "103", "102", "101", "100",
    ]);
    expect(result.canonicalPaths.openHighLowClose).toMatchObject({
      terminalPnl: "2", priceSequence: ["100", "105", "95", "100"], levelPath: canonicalLevelPath,
    });
    expect(result.canonicalPaths.openLowHighClose).toMatchObject({ terminalPnl: "2", priceSequence: ["100", "95", "105", "100"] });
    expect(result.worstWitness.events.map(event => event.type))
      .toEqual(["ENTRY_FILLED", "STOP_FILLED", "TAKE_PROFIT_CANCELLED"]);
    expect(result.fillRanges).toEqual({
      "ENTRY-1": { minPrice: "102", maxPrice: "102", minQuantity: "1", maxQuantity: "1" },
      STOP: { minPrice: "99", maxPrice: "99", minQuantity: "0", maxQuantity: "1" },
      TAKE_PROFIT: { minPrice: "104", maxPrice: "104", minQuantity: "0", maxQuantity: "1" },
    });
  });

  it.each([
    ["FE-C", feC, 24, ["100", "102", "95", "105", "100"], ["100", "105", "95", "100"],
      { entryFilled: true, entryPrice: "102", exitKind: "STOP", exitPrice: "99", pnl: "-3" },
      { entryFilled: true, entryPrice: "102", exitKind: "TAKE_PROFIT", exitPrice: "104", pnl: "2" }],
    ["FE-A", feA, 18, ["100", "96", "104", "101"], ["100", "104", "96", "101"],
      { entryFilled: false, entryPrice: "100", exitKind: "STOP", exitPrice: "97", pnl: "-3" },
      { entryFilled: false, entryPrice: "100", exitKind: "TAKE_PROFIT", exitPrice: "103", pnl: "3" }],
  ] as const)("%s ranks the extreme witnesses by narrative points and then position moves", (
    _name, fixture, worstMoves, worstTurns, bestTurns, worstSignature, bestSignature,
  ) => {
    const { request, levels } = setup(fixture);
    const { worstWitness, bestWitness, terminals } = analyzeEnvelope(fixture);
    expect(replay(request, levels, worstWitness)).toEqual(worstSignature);
    expect(replay(request, levels, bestWitness)).toEqual(bestSignature);
    expect(worstWitness.levelPath.length - 1).toBe(worstMoves);
    expect(worstWitness.priceSequence).toEqual(worstTurns);
    expect(bestWitness.priceSequence).toEqual(bestTurns);
    expect(terminals).toEqual(expect.arrayContaining([worstSignature, bestSignature]));
  });

  it.each(cases)("%s replays witnesses and canonical paths and validates every terminal and OCO", (_name, fixture) => {
    const { request, levels, search } = setup(fixture);
    const result = analyzeEnvelope(fixture);
    for (const [witness, pnl] of [
      [result.worstWitness, result.envelope.terminalGrossPnlMin],
      [result.bestWitness, result.envelope.terminalGrossPnlMax],
    ] as const) {
      const signature = replay(request, levels, witness);
      expect(signature.pnl).toBe(pnl);
      expect(result.terminals).toContainEqual(signature);
    }
    for (const path of Object.values(result.canonicalPaths)) {
      expect(replay(request, levels, path, true)).toEqual(path.signature);
    }
    let bothFilled = 0;
    for (const id of search.terminalIds) {
      const { state } = search.nodes[id];
      expect(state).toMatchObject({ visitedHigh: true, visitedLow: true, levelIndex: levels.closeIndex });
      expect(result.terminals).toContainEqual(summarizeTerminal(request, state).signature);
      if (state.stopStatus === "FILLED" && state.tpStatus === "FILLED") bothFilled++;
    }
    expect(bothFilled).toBe(0);
  });

  it("reports distinct exit orders for FE-A and the correct zero-fill ranges for FE-F", () => {
    expect(analyzeEnvelope(feA).ambiguityKinds).toEqual(["EXIT_ORDER", "PNL_RANGE"]);
    const unfilled = { minPrice: null, maxPrice: null, minQuantity: "0", maxQuantity: "0" };
    const result = analyzeEnvelope(feF);
    expect(result.terminals).toEqual([{ entryFilled: false, entryPrice: null, exitKind: null, exitPrice: null, pnl: "0" }]);
    expect(result.fillRanges).toEqual({ "ENTRY-1": unfilled, STOP: unfilled, TAKE_PROFIT: unfilled });
  });

  it("includes Open gap fills at Open and leaves the sibling unfilled", () => {
    const result = analyzeEnvelope(feE);
    expect(result.worstWitness.events).toEqual([
      { type: "STOP_FILLED", orderId: "STOP", price: "96", step: 0 },
      { type: "TAKE_PROFIT_CANCELLED", orderId: "TAKE_PROFIT", price: "96", step: 0 },
    ]);
    expect(result.fillRanges.STOP).toEqual({ minPrice: "96", maxPrice: "96", minQuantity: "1", maxQuantity: "1" });
  });

  it("prefers the high-first witness when both canonical routes give the same outcome", () => {
    const result = analyzeEnvelope({ ...feC, scenario: { ...feC.scenario, bracket: {} } });
    expect(result.modelOutcome).toBe("DETERMINATE");
    expect(result.worstWitness).toEqual(result.bestWitness);
    expect(result.bestWitness.levelPath).toEqual(["100", "101", "102", "103.5", "105", "103.5", "102", "101", "100", "97.5", "95", "97.5", "100"]);
  });

  it("marks differing position statuses and computes marked PnL for open positions", () => {
    const result = analyzeEnvelope({ ...feC, scenario: { ...feC.scenario, bracket: { stopPrice: "99" } } });
    expect(result.envelope).toEqual({ terminalGrossPnlMin: "-3", terminalGrossPnlMax: "-2" });
    expect(result.ambiguityKinds).toEqual(["EXIT_ORDER", "OPEN_AT_CLOSE", "PNL_RANGE"]);
    expect(result.terminals?.map(terminal => terminal.exitKind)).toEqual(["STOP", null]);
  });

  it("retains both opening OCO ties and uses the first outcome for canonical path display", () => {
    const input = { ...feC, scenario: {
      kind: "PENDING_ENTRY",
      entry: { id: "ENTRY", type: "MARKET", side: "BUY", quantity: "1" },
      bracket: { stopPrice: "101", takeProfitPrice: "99" },
    } };
    const result = analyzeEnvelope(input);
    expect(result.modelOutcome).toBe("AMBIGUOUS");
    expect(result.ambiguityKinds).toEqual(["EXIT_ORDER"]);
    expect(result.terminals?.map(terminal => terminal.exitKind)).toEqual(["STOP", "TAKE_PROFIT"]);
    expect(result.canonicalPaths.openHighLowClose.signature.exitKind).toBe("STOP");
  });

  it("supports flat bars, decimal prices, large quantities and arbitrary order ids", () => {
    const result = analyzeEnvelope({ ...feC,
      bar: { ...feC.bar, open: "100.1", high: "100.1", low: "100.1", close: "100.1", priceScale: 10 },
      scenario: {
        kind: "ACTIVE_POSITION",
        position: { id: "P", side: "SHORT", quantity: "9007199254740993", entryPrice: "100.2" },
      },
    });
    expect(result.envelope).toEqual({ terminalGrossPnlMin: "900719925474099.3", terminalGrossPnlMax: "900719925474099.3" });
    expect(result.bestWitness.priceSequence).toEqual(["100.1"]);
    expect(result.canonicalPaths.openLowHighClose.levelPath).toEqual(["100.1"]);

    const specialId = analyzeEnvelope({
      ...feF, scenario: { ...feF.scenario, entry: { ...feF.scenario.entry, id: "__proto__" } },
    });
    expect(Object.hasOwn(specialId.fillRanges, "__proto__")).toBe(true);
    expect(specialId.fillRanges["__proto__"].maxQuantity).toBe("0");
  });

  it("emits a deterministic state graph and sorted unique signatures", () => {
    const first = analyzeEnvelope(feC);
    const second = analyzeEnvelope(JSON.parse(JSON.stringify(feC)));
    expect(first).toEqual(second);
    expect(JSON.stringify(first)).toBe(JSON.stringify(second));
    const signatureKeys = first.terminals!.map(signature => JSON.stringify(signature));
    expect(signatureKeys).toEqual([...new Set(signatureKeys)].sort());
    const { nodes, edges } = first.eventGraph!;
    expect(nodes).toHaveLength(first.searchStats.visitedStates);
    const terminalNodes = nodes.filter(node => node.terminal);
    expect(terminalNodes).toHaveLength(first.searchStats.terminalStates);
    expect(terminalNodes.every(node => node.levelPrice === "100" && node.visitedHigh && node.visitedLow)).toBe(true);
    expect(edges.length).toBeGreaterThan(nodes.length);
    const { levels } = setup(feC);
    for (const edge of edges) {
      const from = parsePrice2(nodes[edge.from].levelPrice, feC.bar.priceScale)!;
      const to = parsePrice2(nodes[edge.to].levelPrice, feC.bar.priceScale)!;
      expect(Math.abs(levels.prices2.indexOf(from) - levels.prices2.indexOf(to))).toBe(1);
      expect(edge.direction).toBe(to > from ? "UP" : "DOWN");
    }
  });

  it("returns UNKNOWN_LIMIT with empty output even if a terminal was reached before the cap", () => {
    const { request, levels, search } = setup(feC);
    const firstTerminalId = search.terminalIds[0];
    const limit = firstTerminalId + 1;
    expect(searchStates(request, levels, limit)).toEqual({ status: "UNKNOWN_LIMIT", visitedStates: limit });
    const result = analyzeEnvelopeInternal(feC, limit);
    expect(result).toMatchObject({
      analysisStatus: "UNKNOWN_LIMIT", modelOutcome: "UNKNOWN", actualFillTruth: "UNKNOWN_FROM_OHLC",
      envelope: { terminalGrossPnlMin: "", terminalGrossPnlMax: "" }, fillRanges: {},
      bestWitness: { priceSequence: [], levelPath: [], events: [] },
      worstWitness: { priceSequence: [], levelPath: [], events: [] },
      searchStats: { visitedStates: limit, terminalStates: 0 },
    });
    expect(result.terminals).toBeUndefined();
    expect(result.eventGraph).toBeUndefined();
    expect(analyzeEnvelopeInternal(feC, search.nodes.length)).toEqual(analyzeEnvelope(feC));
  });

  it.each([
    ["higher price scale", { priceScale: 10_000_000 }],
    ["redundant fractional zeros", { open: "100.00" }],
  ])("preserves the FE-C envelope with %s", (_name, bar) => {
    const result = analyzeEnvelope({ ...feC, bar: { ...feC.bar, ...bar } });
    expect(result.analysisStatus).toBe("COMPLETE");
    expect(result.envelope).toEqual({ terminalGrossPnlMin: "-3", terminalGrossPnlMax: "2" });
  });

  it("returns INVALID_INPUT before starting search and supplies validation errors", () => {
    const result = analyzeEnvelope({ ...feC, bar: { ...feC.bar, high: "99" } });
    expect(result).toMatchObject({
      analysisStatus: "INVALID_INPUT", modelOutcome: "UNKNOWN", actualFillTruth: "UNKNOWN_FROM_OHLC",
      envelope: { terminalGrossPnlMin: "", terminalGrossPnlMax: "" },
      searchStats: { visitedStates: 0, terminalStates: 0 },
      validationErrors: [expect.stringContaining("bar must satisfy")],
      worstWitness: { priceSequence: [], levelPath: [], events: [] },
    });
  });
});

describe("interior reversals", () => {
  it.each([
    ["BUY", "102", "104", "2"],
    ["SELL", "98", "96", "2"],
    ["BUY", "102", "103", "1"],
  ])("%s stop %s and target %s can fill either exit", (side, triggerPrice, takeProfitPrice, max) => {
    const fixture = {
      ...feC,
      scenario: {
        ...feC.scenario,
        entry: { ...feC.scenario.entry, side, triggerPrice },
        bracket: { stopPrice: triggerPrice, takeProfitPrice },
      },
    };
    const result = analyzeEnvelope(fixture);
    expect(result).toMatchObject({
      analysisStatus: "COMPLETE",
      modelOutcome: "AMBIGUOUS",
      envelope: { terminalGrossPnlMin: "0", terminalGrossPnlMax: max },
      fillRanges: { STOP: { minQuantity: "0", maxQuantity: "1" } },
    });
    const { request, levels } = setup(fixture);
    expect(replay(request, levels, result.worstWitness)).toEqual({
      entryFilled: true, entryPrice: triggerPrice, exitKind: "STOP", exitPrice: triggerPrice, pnl: "0",
    });
    expect(replay(request, levels, result.bestWitness)).toEqual({
      entryFilled: true, entryPrice: triggerPrice, exitKind: "TAKE_PROFIT", exitPrice: takeProfitPrice, pnl: max,
    });
    const midpoint = formatPrice2(BigInt(triggerPrice) + BigInt(takeProfitPrice), 1);
    expect(result.worstWitness.priceSequence).toContain(midpoint);
  });

  it("prefers the shorter FE-C worst witness over the Book example at the same terminal", () => {
    const { request, levels } = setup(feC);
    const { worstWitness } = analyzeEnvelope(feC);
    const exampleWitness = {
      priceSequence: ["100", "102", "99", "105", "95", "100"],
      levelPath: [
        "100", "101", "102", "101", "100", "99.5", "99", "99.5", "100", "101", "102", "103",
        "104", "104.5", "105", "104.5", "104", "103", "102", "101", "100", "99.5", "99", "97",
        "95", "97", "99", "99.5", "100",
      ],
      events: worstWitness.events,
    };
    expect(replay(request, levels, exampleWitness)).toEqual(replay(request, levels, worstWitness));
    expect(worstWitness.levelPath.length).toBeLessThan(exampleWitness.levelPath.length);
  });
});

it("records Open and same-step OCO events at witness step zero", () => {
  const { worstWitness } = analyzeEnvelope(feE);
  expect(worstWitness.events.map(event => event.step)).toEqual([0, 0]);
});

it("chooses the shorter witness when an extra interior turn shares the AT sequence", () => {
  const fixture = {
    ...feC,
    bar: { ...feC.bar, open: "101", close: "101", high: "102", low: "100" },
    scenario: { ...feC.scenario, bracket: { stopPrice: "102", takeProfitPrice: "101" } },
  };
  const { request, levels } = setup(fixture);
  const { worstWitness } = analyzeEnvelope(fixture);
  expect(worstWitness.priceSequence).toEqual(["101", "102", "100", "101"]);
  expect(worstWitness.levelPath).toHaveLength(9);
  expect(replay(request, levels, worstWitness).pnl).toBe("-1");
});

it("preserves an extreme only reachable after passing an earlier legal Close", () => {
  const fixture = {
    ...feC,
    bar: { ...feC.bar, close: "101", high: "102", low: "100" },
    scenario: { ...feC.scenario, bracket: { stopPrice: "100", takeProfitPrice: "101" } },
  };
  const { request, levels } = setup(fixture);
  const result = analyzeEnvelope(fixture);
  expect(result.envelope).toEqual({ terminalGrossPnlMin: "-2", terminalGrossPnlMax: "-1" });
  expect(result.worstWitness.priceSequence).toEqual(["100", "102", "100", "101"]);
  expect(replay(request, levels, result.worstWitness).pnl).toBe("-2");
});
