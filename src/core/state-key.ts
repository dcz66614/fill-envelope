import type { State } from "./types";

export function stateKey(state: State): string {
  return [
    state.levelIndex, state.visitedHigh, state.visitedLow, state.entryStatus, state.positionStatus,
    state.stopStatus, state.tpStatus, state.entryPriceUnits, state.exitPriceUnits, state.exitKind,
  ].join("|");
}
