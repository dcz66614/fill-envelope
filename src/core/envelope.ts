import { criticalLevelsFor, MAX_CRITICAL_LEVELS, positionGridFor, type PositionGrid } from "./critical-levels";
import { formatPrice, formatPrice2 } from "./price";
import { isTerminal, MAX_STATES, searchStates, type CompleteSearch } from "./search";
import { isLong, processOpen, processSegment, type Transition } from "./transitions";
import type {
  AmbiguityKind, AnalysisResult, ExitKind, FillEvent, FillRange, ParsedRequest,
  PathResult, State, TerminalSignature, Witness,
} from "./types";
import { FROZEN_ASSUMPTIONS, validateRequest } from "./validate";

interface Terminal {
  state: State;
  pnl: bigint;
  signature: TerminalSignature;
}

function quantityFor({ scenario }: ParsedRequest): bigint {
  return scenario.kind === "ACTIVE_POSITION" ? scenario.position.quantity : scenario.entry.quantity;
}

export function summarizeTerminal(request: ParsedRequest, state: State): Terminal {
  const scale = request.bar.priceScale;
  const entry = state.entryPriceUnits;
  const exit = state.positionStatus === "CLOSED" ? state.exitPriceUnits : request.bar.close;
  const direction = isLong(request.scenario) ? 1n : -1n;
  const pnl = entry === null || exit === null ? 0n : quantityFor(request) * direction * (exit - entry);
  return {
    state,
    pnl,
    signature: {
      entryFilled: state.entryStatus === "FILLED",
      entryPrice: entry === null ? null : formatPrice(entry, scale),
      exitKind: state.exitKind,
      exitPrice: state.exitPriceUnits === null ? null : formatPrice(state.exitPriceUnits, scale),
      pnl: formatPrice(pnl, scale),
    },
  };
}

function emptyWitness(): Witness {
  return { priceSequence: [], levelPath: [], events: [] };
}

function emptyPath(): PathResult {
  return {
    ...emptyWitness(), terminalPnl: "",
    signature: { entryFilled: false, entryPrice: null, exitKind: null, exitPrice: null, pnl: "" },
  };
}

function incompleteResult(status: "INVALID_INPUT" | "UNKNOWN_LIMIT", visitedStates = 0): AnalysisResult {
  return {
    schema: "fill-envelope-result/v1",
    analysisStatus: status,
    modelOutcome: "UNKNOWN",
    actualFillTruth: "UNKNOWN_FROM_OHLC",
    ambiguityKinds: [],
    envelope: { terminalGrossPnlMin: "", terminalGrossPnlMax: "" },
    fillRanges: {},
    bestWitness: emptyWitness(),
    worstWitness: emptyWitness(),
    canonicalPaths: { openHighLowClose: emptyPath(), openLowHighClose: emptyPath() },
    searchStats: { visitedStates, terminalStates: 0 },
    assumptionsApplied: status === "INVALID_INPUT" ? [] : Object.values(FROZEN_ASSUMPTIONS),
  };
}

function createWitness(
  request: ParsedRequest,
  grid: PositionGrid,
  indices: number[],
  events: FillEvent[],
): Witness {
  const priceAt = (index: number) => formatPrice2(grid.prices2[index], request.bar.priceScale);
  return {
    priceSequence: turningSteps(indices).map(step => priceAt(indices[step])),
    levelPath: indices.map(priceAt),
    events,
  };
}

function turningSteps(indices: number[]): number[] {
  return indices.flatMap((index, step) => step === 0 || step === indices.length - 1
    || (index > indices[step - 1]) !== (indices[step + 1] > index) ? [step] : []);
}

interface WitnessCandidate {
  path: number[];
  turns: number[];
  pointCount: number;
}

const MAX_WITNESS_CANDIDATES = 50_000;

function compareWitnesses(a: WitnessCandidate, b: WitnessCandidate): number {
  // Minimize narrative points first. For ties, Book §5.2 step 6 and §2.2 step 5
  // favor the shortest path in position moves. The §7.2 witness is illustrative (合成示例).
  const pointCountDifference = a.pointCount - b.pointCount;
  if (pointCountDifference !== 0) return pointCountDifference;
  const moveCountDifference = a.path.length - b.path.length;
  if (moveCountDifference !== 0) return moveCountDifference;
  for (let i = 0; i < Math.min(a.turns.length, b.turns.length); i++) {
    if (a.turns[i] !== b.turns[i]) return b.turns[i] - a.turns[i];
  }
  return b.turns.length - a.turns.length;
}

function eventsAtStep(events: Transition["events"], step: number): FillEvent[] {
  return events.map(event => ({ ...event, step }));
}

function selectWitness(
  request: ParsedRequest,
  grid: PositionGrid,
  search: CompleteSearch,
  terminals: Terminal[],
  pnl: bigint,
): Witness {
  const { nodes, terminalIds, adjacency } = search;
  const terminalSet = new Set(terminalIds);
  const extremeIds = new Set(terminalIds.filter((_, i) => terminals[i].pnl === pnl));
  const levelIndexFor = (id: number) => nodes[id].state.levelIndex;
  const replayEvents = (path: number[]): FillEvent[] => {
    const events = eventsAtStep(nodes[path[0]].events, 0);
    for (let step = 1; step < path.length; step++) {
      const { state } = nodes[path[step - 1]];
      events.push(...eventsAtStep(processSegment(request, grid, state, levelIndexFor(path[step])).events, step));
    }
    return events;
  };
  let selected: WitnessCandidate | undefined;
  let candidateCount = 0;
  const path: number[] = [];
  const onPath = new Set<number>();
  const visit = (id: number): void => {
    path.push(id);
    onPath.add(id);
    if (terminalSet.has(id)) {
      if (extremeIds.has(id)) {
        candidateCount++;
        const atLevels: number[] = [];
        const atSteps: number[] = [];
        for (const [step, nodeId] of path.entries()) {
          const index = levelIndexFor(nodeId);
          if (index % 2 !== 0 || index === atLevels.at(-1)) continue;
          atLevels.push(index);
          atSteps.push(step);
        }
        const turnOffsets = turningSteps(atLevels);
        const points = new Set([0, path.length - 1]);
        for (const offset of turnOffsets.slice(1, -1)) points.add(atSteps[offset]);
        for (const event of replayEvents(path)) {
          if (event.type.endsWith("_FILLED")) points.add(event.step);
        }
        const candidate = { path, turns: turnOffsets.map(offset => atLevels[offset]), pointCount: points.size };
        // A full tie keeps the first path discovered in DFS order.
        if (selected === undefined || compareWitnesses(candidate, selected) < 0) {
          selected = { ...candidate, path: [...path] };
        }
      }
    } else {
      for (const to of adjacency[id]) {
        if (!onPath.has(to)) visit(to);
        if (candidateCount >= MAX_WITNESS_CANDIDATES) break;
      }
    }
    onPath.delete(id);
    path.pop();
  };

  for (let id = 0; id < nodes.length && nodes[id].parent === null; id++) {
    visit(id);
    if (candidateCount >= MAX_WITNESS_CANDIDATES) break;
  }

  let witnessPath = selected?.path;
  if (candidateCount >= MAX_WITNESS_CANDIDATES) {
    witnessPath = firstExtremePath(search, terminalSet, extremeIds);
  } else if (witnessPath === undefined) {
    // Some extremes require passing Close after both extrema, then continuing.
    // Exhausted DFS found no first-terminal path, so use the full BFS parents.
    const firstExtreme = terminalIds.find(id => extremeIds.has(id))!;
    witnessPath = pathFromParents(firstExtreme, id => nodes[id].parent);
  }

  return createWitness(request, grid, witnessPath.map(levelIndexFor), replayEvents(witnessPath));
}

function firstExtremePath(
  { nodes, adjacency }: CompleteSearch,
  terminalIds: ReadonlySet<number>,
  extremeIds: ReadonlySet<number>,
): number[] {
  // The full search can expand past terminals. For the truncated witness search,
  // discover BFS parents without expanding any terminal, so an earlier terminal
  // cannot appear on the chosen path.
  const queue = nodes.flatMap(({ parent }, id) => parent === null ? [id] : []);
  const parents = new Map<number, number | null>(queue.map(id => [id, null]));
  for (let head = 0; head < queue.length; head++) {
    const id = queue[head];
    if (extremeIds.has(id)) return pathFromParents(id, step => parents.get(step)!);
    if (terminalIds.has(id)) continue;
    for (const to of adjacency[id]) {
      if (parents.has(to)) continue;
      parents.set(to, id);
      queue.push(to);
    }
  }
  throw new Error("No extreme witness reaches Close without an earlier terminal.");
}

function pathFromParents(terminal: number, parentOf: (id: number) => number | null): number[] {
  const path: number[] = [];
  for (let id: number | null = terminal; id !== null; id = parentOf(id)) path.push(id);
  return path.reverse();
}

function walkPath(request: ParsedRequest, grid: PositionGrid, targets: number[]): PathResult {
  // Canonical paths use the first Open outcome when there is a same-price OCO tie.
  const opening = processOpen(request, grid)[0];
  let state = opening.state;
  const indices = [state.levelIndex];
  const events = eventsAtStep(opening.events, 0);
  for (const target of targets) {
    while (state.levelIndex !== target) {
      const index = state.levelIndex + (state.levelIndex < target ? 2 : -2);
      const next = processSegment(request, grid, state, index);
      indices.push(index);
      events.push(...eventsAtStep(next.events, indices.length - 1));
      state = next.state;
    }
  }
  const { signature } = summarizeTerminal(request, state);
  return { ...createWitness(request, grid, indices, events), terminalPnl: signature.pnl, signature };
}

function ambiguityKinds(terminals: Terminal[], min: bigint, max: bigint): AmbiguityKind[] {
  const kinds: AmbiguityKind[] = [];
  const signatures = terminals.map(terminal => terminal.signature);
  if (new Set(signatures.map(signature => signature.entryFilled)).size > 1) kinds.push("ENTRY_FILL");
  if (new Set(signatures.filter(signature => signature.entryFilled).map(signature => signature.entryPrice)).size > 1) {
    kinds.push("ENTRY_PRICE");
  }
  const exitPrices = new Map<ExitKind | null, Set<string | null>>();
  for (const { exitKind, exitPrice } of signatures) {
    const prices = exitPrices.get(exitKind) ?? new Set();
    prices.add(exitPrice);
    exitPrices.set(exitKind, prices);
  }
  if (exitPrices.size > 1) kinds.push("EXIT_ORDER");
  if ([...exitPrices.values()].some(prices => prices.size > 1)) kinds.push("EXIT_PRICE");
  if (new Set(terminals.map(terminal => terminal.state.positionStatus)).size > 1) kinds.push("OPEN_AT_CLOSE");
  if (min !== max) kinds.push("PNL_RANGE");
  return kinds;
}

function fillRanges(request: ParsedRequest, terminals: Terminal[]): Record<string, FillRange> {
  const { bar, scenario } = request;
  const quantity = quantityFor(request).toString();
  const orders: [string, (state: State) => bigint | null][] = [];
  if (scenario.kind === "PENDING_ENTRY") orders.push([scenario.entry.id, state => state.entryPriceUnits]);
  if (scenario.bracket.stopPrice !== undefined) orders.push(["STOP", state => state.stopStatus === "FILLED" ? state.exitPriceUnits : null]);
  if (scenario.bracket.takeProfitPrice !== undefined) {
    orders.push(["TAKE_PROFIT", state => state.tpStatus === "FILLED" ? state.exitPriceUnits : null]);
  }
  return Object.fromEntries(orders.map(([id, filledPrice]) => {
    let min: bigint | null = null;
    let max: bigint | null = null;
    let allFilled = true;
    for (const { state } of terminals) {
      const price = filledPrice(state);
      if (price === null) {
        allFilled = false;
        continue;
      }
      if (min === null || price < min) min = price;
      if (max === null || price > max) max = price;
    }
    const range: FillRange = {
      minPrice: min === null ? null : formatPrice(min, bar.priceScale),
      maxPrice: max === null ? null : formatPrice(max, bar.priceScale),
      minQuantity: allFilled ? quantity : "0",
      maxQuantity: max === null ? "0" : quantity,
    };
    return [id, range];
  }));
}

export function analyzeEnvelopeInternal(request: unknown, maxStates = MAX_STATES): AnalysisResult {
  const validation = validateRequest(request);
  if (!validation.ok) {
    return { ...incompleteResult("INVALID_INPUT"), validationErrors: validation.errors };
  }

  const parsed = validation.parsed;
  const levels = criticalLevelsFor(parsed);
  if (levels === null) {
    return { ...incompleteResult("INVALID_INPUT"), validationErrors: [`At most ${MAX_CRITICAL_LEVELS} critical prices are supported.`] };
  }
  const grid = positionGridFor(levels);
  const search = searchStates(parsed, grid, maxStates);
  if (search.status === "UNKNOWN_LIMIT") return incompleteResult(search.status, search.visitedStates);

  const { nodes, terminalIds, edges } = search;
  const terminals = terminalIds.map(id => summarizeTerminal(parsed, nodes[id].state));
  const signatures = new Map(terminals.map(({ signature }) => [JSON.stringify(signature), signature]));
  let worst = 0;
  let best = 0;
  for (let i = 1; i < terminals.length; i++) {
    if (terminals[i].pnl < terminals[worst].pnl) worst = i;
    if (terminals[i].pnl > terminals[best].pnl) best = i;
  }
  const [low, high, close] = [grid.lowIndex, grid.highIndex, grid.closeIndex];
  return {
    schema: "fill-envelope-result/v1",
    analysisStatus: "COMPLETE",
    modelOutcome: signatures.size === 1 ? "DETERMINATE" : "AMBIGUOUS",
    actualFillTruth: "UNKNOWN_FROM_OHLC",
    ambiguityKinds: ambiguityKinds(terminals, terminals[worst].pnl, terminals[best].pnl),
    envelope: {
      terminalGrossPnlMin: terminals[worst].signature.pnl,
      terminalGrossPnlMax: terminals[best].signature.pnl,
    },
    fillRanges: fillRanges(parsed, terminals),
    worstWitness: selectWitness(parsed, grid, search, terminals, terminals[worst].pnl),
    bestWitness: selectWitness(parsed, grid, search, terminals, terminals[best].pnl),
    canonicalPaths: {
      openHighLowClose: walkPath(parsed, grid, [high, low, close]),
      openLowHighClose: walkPath(parsed, grid, [low, high, close]),
    },
    searchStats: { visitedStates: nodes.length, terminalStates: terminalIds.length },
    assumptionsApplied: Object.values(FROZEN_ASSUMPTIONS),
    terminals: [...signatures.keys()].sort().map(key => signatures.get(key)!),
    ...(edges === undefined ? { eventGraphOmitted: true } : {
      eventGraph: {
        nodes: nodes.map(({ state }, id) => ({
          id,
          levelPrice: formatPrice2(grid.prices2[state.levelIndex], parsed.bar.priceScale),
          visitedHigh: state.visitedHigh,
          visitedLow: state.visitedLow,
          entryStatus: state.entryStatus,
          positionStatus: state.positionStatus,
          stopStatus: state.stopStatus,
          tpStatus: state.tpStatus,
          terminal: isTerminal(state, grid),
        })),
        edges,
      },
    }),
  };
}
