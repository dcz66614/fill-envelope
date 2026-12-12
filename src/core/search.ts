import type { PositionGrid } from "./critical-levels";
import { stateKey } from "./state-key";
import { processOpen, processSegment, type Transition } from "./transitions";
import type { EventGraphEdge, ParsedRequest, State } from "./types";

export const MAX_STATES = 50_000;
const MAX_GRAPH_NODES = 2_000;

interface SearchNode extends Transition {
  parent: number | null;
}

type SearchResult =
  | { status: "UNKNOWN_LIMIT"; visitedStates: number }
  | { status: "COMPLETE"; nodes: SearchNode[]; terminalIds: number[]; adjacency: number[][]; edges?: EventGraphEdge[] };

export function isTerminal(state: State, { closeIndex }: PositionGrid): boolean {
  return state.visitedHigh && state.visitedLow && state.levelIndex === closeIndex;
}

export function searchStates(
  request: ParsedRequest,
  grid: PositionGrid,
  maxStates = MAX_STATES,
): SearchResult {
  const nodes: SearchNode[] = [];
  const terminalIds: number[] = [];
  const adjacency: number[][] = [];
  const idsByState = new Map<string, number>();
  let edges: EventGraphEdge[] | undefined = [];
  const addNode = (key: string, transition: Transition, parent: number | null): number => {
    const id = nodes.length;
    nodes.push({ ...transition, parent });
    adjacency.push([]);
    idsByState.set(key, id);
    if (nodes.length > MAX_GRAPH_NODES) edges = undefined;
    return id;
  };

  for (const initial of processOpen(request, grid)) {
    if (nodes.length >= maxStates) return { status: "UNKNOWN_LIMIT", visitedStates: nodes.length };
    addNode(stateKey(initial.state), initial, null);
  }

  // Nodes are appended in BFS order, and the first discovery records a shortest path.
  for (let from = 0; from < nodes.length; from++) {
    const { state } = nodes[from];
    if (isTerminal(state, grid)) terminalIds.push(from);
    // A legal path can pass through Close and continue before ending at Close again.
    // Even indices are AT levels, odd indices are BETWEEN. Visit up first.
    for (const nextIndex of [state.levelIndex + 1, state.levelIndex - 1]) {
      if (nextIndex < 0 || nextIndex >= grid.prices2.length) continue;
      const next = processSegment(request, grid, state, nextIndex);
      const key = stateKey(next.state);
      let to = idsByState.get(key);
      if (to === undefined) {
        if (nodes.length >= maxStates) return { status: "UNKNOWN_LIMIT", visitedStates: nodes.length };
        to = addNode(key, next, from);
      }
      adjacency[from].push(to);
      edges?.push({ from, to, direction: nextIndex > state.levelIndex ? "UP" : "DOWN" });
    }
  }
  return { status: "COMPLETE", nodes, terminalIds, adjacency, edges };
}

export type CompleteSearch = Extract<SearchResult, { status: "COMPLETE" }>;
