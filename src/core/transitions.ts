import type { PositionGrid } from "./critical-levels";
import { formatPrice } from "./price";
import type {
  BracketStatus, ExitKind, FillEvent, OrderSide, ParsedRequest, ParsedScenario, State,
} from "./types";

type SegmentEvent = Omit<FillEvent, "step">;

export interface Transition {
  state: State;
  events: SegmentEvent[];
}

type TriggerType = "STOP" | "LIMIT";
type IsTriggered = (type: TriggerType, side: OrderSide, trigger: bigint) => boolean;

function bracketStatus(trigger: bigint | undefined, open: boolean): BracketStatus {
  if (trigger === undefined) return "NOT_PRESENT";
  return open ? "ACTIVE" : "INACTIVE";
}

export function isLong(scenario: ParsedScenario): boolean {
  return scenario.kind === "ACTIVE_POSITION" ? scenario.position.side === "LONG" : scenario.entry.side === "BUY";
}

function fillExit(state: State, events: SegmentEvent[], kind: ExitKind, units: bigint, scale: number): Transition {
  const price = formatPrice(units, scale);
  const next: State = { ...state, positionStatus: "CLOSED", exitPriceUnits: units, exitKind: kind };
  const resultEvents: SegmentEvent[] = [...events, { type: `${kind}_FILLED`, orderId: kind, price }];
  if (kind === "STOP") {
    next.stopStatus = "FILLED";
    if (state.tpStatus === "ACTIVE") {
      next.tpStatus = "CANCELLED";
      resultEvents.push({ type: "TAKE_PROFIT_CANCELLED", orderId: "TAKE_PROFIT", price });
    }
  } else {
    next.tpStatus = "FILLED";
    if (state.stopStatus === "ACTIVE") {
      next.stopStatus = "CANCELLED";
      resultEvents.push({ type: "STOP_CANCELLED", orderId: "STOP", price });
    }
  }
  return { state: next, events: resultEvents };
}

function resolveFills(
  { bar, scenario }: ParsedRequest,
  initial: State,
  triggered: IsTriggered,
  openPrice?: bigint,
): [Transition, ...Transition[]] {
  const events: SegmentEvent[] = [];
  const { stopPrice, takeProfitPrice } = scenario.bracket;
  let state = initial;
  if (state.entryStatus === "PENDING" && scenario.kind === "PENDING_ENTRY") {
    const { entry } = scenario;
    const fills = entry.type === "MARKET" ? openPrice !== undefined : triggered(entry.type, entry.side, entry.triggerPrice);
    const fillPrice = openPrice ?? entry.triggerPrice;
    if (fills && fillPrice !== null) {
      state = {
        ...state,
        entryStatus: "FILLED",
        positionStatus: "OPEN",
        entryPriceUnits: fillPrice,
        stopStatus: bracketStatus(stopPrice, true),
        tpStatus: bracketStatus(takeProfitPrice, true),
      };
      events.push({ type: "ENTRY_FILLED", orderId: entry.id, price: formatPrice(fillPrice, bar.priceScale) });
    }
  }

  // Entry can activate exits, and an exit ends the lifecycle. These two phases reach the fixpoint.
  if (state.positionStatus !== "OPEN") return [{ state, events }];
  const side = isLong(scenario) ? "SELL" : "BUY";
  const stop = state.stopStatus === "ACTIVE" && stopPrice !== undefined && triggered("STOP", side, stopPrice)
    ? fillExit(state, events, "STOP", openPrice ?? stopPrice, bar.priceScale) : null;
  const tp = state.tpStatus === "ACTIVE" && takeProfitPrice !== undefined && triggered("LIMIT", side, takeProfitPrice)
    ? fillExit(state, events, "TAKE_PROFIT", openPrice ?? takeProfitPrice, bar.priceScale) : null;
  // Book §4.3 retains both Open OCO tie orders, each with its sibling cancelled.
  if (stop && tp) return [stop, tp];
  return [stop ?? tp ?? { state, events }];
}

export function processOpen(request: ParsedRequest, grid: PositionGrid): [Transition, ...Transition[]] {
  const { bar: { open }, scenario } = request;
  const active = scenario.kind === "ACTIVE_POSITION";
  const state: State = {
    levelIndex: grid.openIndex,
    visitedHigh: grid.openIndex === grid.highIndex,
    visitedLow: grid.openIndex === grid.lowIndex,
    entryStatus: active ? "NOT_PRESENT" : "PENDING",
    positionStatus: active ? "OPEN" : "FLAT",
    stopStatus: bracketStatus(scenario.bracket.stopPrice, active),
    tpStatus: bracketStatus(scenario.bracket.takeProfitPrice, active),
    entryPriceUnits: active ? scenario.position.entryPrice : null,
    exitPriceUnits: null,
    exitKind: null,
  };
  return resolveFills(request, state, (type, side, trigger) => {
    const needsUp = (type === "STOP") === (side === "BUY");
    return needsUp ? open >= trigger : open <= trigger;
  }, open);
}

export function processSegment(
  request: ParsedRequest,
  grid: PositionGrid,
  before: State,
  levelIndex: number,
): Transition {
  const prev = grid.prices2[before.levelIndex];
  const cur = grid.prices2[levelIndex];
  const state = {
    ...before, levelIndex,
    visitedHigh: before.visitedHigh || levelIndex === grid.highIndex,
    visitedLow: before.visitedLow || levelIndex === grid.lowIndex,
  };
  const [transition] = resolveFills(request, state, (type, side, trigger) => {
    const needsUp = (type === "STOP") === (side === "BUY");
    const trigger2 = 2n * trigger;
    return needsUp ? prev < trigger2 && trigger2 <= cur : prev > trigger2 && trigger2 >= cur;
  });
  return transition;
}
