export type OrderType = "MARKET" | "LIMIT" | "STOP";
export type OrderSide = "BUY" | "SELL";
export type PositionSide = "LONG" | "SHORT";

export interface OHLCBar {
  id: string;
  open: string;
  high: string;
  low: string;
  close: string;
  priceScale: number;
}

export interface FrozenAssumptions {
  intrabarPath: "CONTINUOUS_NO_GAPS";
  limitTouch: "ASSUME_FULL_FILL";
  partialFills: "DISABLED";
  fees: "ZERO";
  slippage: "ZERO";
}

export interface Bracket {
  stopPrice?: string;
  takeProfitPrice?: string;
}

export interface ActivePositionScenario {
  kind: "ACTIVE_POSITION";
  position: { id: string; side: PositionSide; quantity: string; entryPrice: string };
  bracket?: Bracket;
}

export interface PendingEntryScenario {
  kind: "PENDING_ENTRY";
  entry: { id: string; side: OrderSide; quantity: string } & (
    | { type: "MARKET"; triggerPrice?: never }
    | { type: "LIMIT" | "STOP"; triggerPrice: string }
  );
  bracket?: Bracket;
}

export interface AnalyzeRequest {
  schema: "fill-envelope/v1";
  bar: OHLCBar;
  scenario: ActivePositionScenario | PendingEntryScenario;
  assumptions: FrozenAssumptions;
}

export interface ParsedBar {
  id: string;
  open: bigint;
  high: bigint;
  low: bigint;
  close: bigint;
  priceScale: number;
}

export interface ParsedBracket {
  stopPrice?: bigint;
  takeProfitPrice?: bigint;
}

export type ParsedScenario =
  | {
      kind: "ACTIVE_POSITION";
      position: { id: string; side: PositionSide; quantity: bigint; entryPrice: bigint };
      bracket: ParsedBracket;
    }
  | {
      kind: "PENDING_ENTRY";
      entry: { id: string; side: OrderSide; quantity: bigint } & (
        | { type: "MARKET"; triggerPrice: null }
        | { type: "LIMIT" | "STOP"; triggerPrice: bigint }
      );
      bracket: ParsedBracket;
    };

export interface ParsedRequest {
  bar: ParsedBar;
  scenario: ParsedScenario;
}

export type EntryStatus = "PENDING" | "FILLED" | "NOT_PRESENT";
export type PositionStatus = "FLAT" | "OPEN" | "CLOSED";
export type BracketStatus = "INACTIVE" | "ACTIVE" | "FILLED" | "CANCELLED" | "NOT_PRESENT";
export type ExitKind = "STOP" | "TAKE_PROFIT";

export interface State {
  levelIndex: number;
  visitedHigh: boolean;
  visitedLow: boolean;
  entryStatus: EntryStatus;
  positionStatus: PositionStatus;
  stopStatus: BracketStatus;
  tpStatus: BracketStatus;
  entryPriceUnits: bigint | null;
  exitPriceUnits: bigint | null;
  exitKind: ExitKind | null;
}

export interface FillEvent {
  type: "ENTRY_FILLED" | "STOP_FILLED" | "TAKE_PROFIT_FILLED" | "STOP_CANCELLED" | "TAKE_PROFIT_CANCELLED";
  orderId: string;
  price: string;
  step: number;
}

export interface TerminalSignature {
  // ACTIVE_POSITION has entryFilled false and entryPrice set to the position's entry price.
  entryFilled: boolean;
  entryPrice: string | null;
  exitKind: ExitKind | null;
  exitPrice: string | null;
  pnl: string;
}

export interface Witness {
  priceSequence: string[];
  levelPath: string[];
  events: FillEvent[];
}

export interface PathResult extends Witness {
  terminalPnl: string;
  signature: TerminalSignature;
}

export interface FillRange {
  minPrice: string | null;
  maxPrice: string | null;
  minQuantity: string;
  maxQuantity: string;
}

export interface EventGraphNode {
  id: number;
  levelPrice: string;
  visitedHigh: boolean;
  visitedLow: boolean;
  entryStatus: EntryStatus;
  positionStatus: PositionStatus;
  stopStatus: BracketStatus;
  tpStatus: BracketStatus;
  terminal: boolean;
}

export interface EventGraphEdge {
  from: number;
  to: number;
  direction: "UP" | "DOWN";
}

export interface EventGraph {
  nodes: EventGraphNode[];
  edges: EventGraphEdge[];
}

export type AmbiguityKind =
  | "ENTRY_FILL" | "ENTRY_PRICE" | "EXIT_ORDER" | "EXIT_PRICE" | "OPEN_AT_CLOSE" | "PNL_RANGE";

export interface AnalysisResult {
  schema: "fill-envelope-result/v1";
  analysisStatus: "COMPLETE" | "INVALID_INPUT" | "UNKNOWN_LIMIT";
  modelOutcome: "DETERMINATE" | "AMBIGUOUS" | "UNKNOWN";
  actualFillTruth: "UNKNOWN_FROM_OHLC";
  ambiguityKinds: AmbiguityKind[];
  envelope: {
    terminalGrossPnlMin: string;
    terminalGrossPnlMax: string;
  };
  fillRanges: Record<string, FillRange>;
  worstWitness: Witness;
  bestWitness: Witness;
  canonicalPaths: {
    openHighLowClose: PathResult;
    openLowHighClose: PathResult;
  };
  searchStats: { visitedStates: number; terminalStates: number };
  assumptionsApplied: string[];
  validationErrors?: string[];
  terminals?: TerminalSignature[];
  eventGraph?: EventGraph;
  eventGraphOmitted?: true;
}
