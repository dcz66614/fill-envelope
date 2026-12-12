import type { AnalysisResult, AnalyzeRequest } from "../core";
import { validateRequest } from "../core/validate";

export const EXPORT_SCHEMA = "fill-envelope-export/v1";

export interface ExportDocument {
  schema: typeof EXPORT_SCHEMA;
  request: AnalyzeRequest;
  result: AnalysisResult;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isString(value: unknown): value is string {
  return typeof value === "string";
}

function nullableString(value: unknown) {
  return value === null || isString(value);
}

function count(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function oneOf(value: unknown, ...options: string[]) {
  return isString(value) && options.includes(value);
}

function optional(value: unknown, check: (item: unknown) => boolean) {
  return value === undefined || check(value);
}

function arrayOf(value: unknown, check: (item: unknown) => boolean): value is unknown[] {
  return Array.isArray(value) && value.every(check);
}

function isEvent(value: unknown, levelPath: unknown[], allowLegacyEvents: boolean) {
  return isRecord(value)
    && oneOf(value.type, "ENTRY_FILLED", "STOP_FILLED", "TAKE_PROFIT_FILLED", "STOP_CANCELLED", "TAKE_PROFIT_CANCELLED")
    && isString(value.orderId) && isString(value.price)
    && ((allowLegacyEvents && !Object.hasOwn(value, "step"))
      || (count(value.step) && levelPath[value.step] === value.price));
}

function isWitness(value: unknown, allowLegacyEvents: boolean) {
  if (!isRecord(value)) return false;
  const { levelPath } = value;
  return arrayOf(value.priceSequence, isString) && arrayOf(levelPath, isString)
    && arrayOf(value.events, event => isEvent(event, levelPath, allowLegacyEvents));
}

function isSignature(value: unknown) {
  return isRecord(value) && typeof value.entryFilled === "boolean"
    && nullableString(value.entryPrice) && nullableString(value.exitPrice)
    && (value.exitKind === null || oneOf(value.exitKind, "STOP", "TAKE_PROFIT")) && isString(value.pnl);
}

function isPath(value: unknown, allowLegacyEvents: boolean) {
  return isRecord(value) && isWitness(value, allowLegacyEvents) && isString(value.terminalPnl) && isSignature(value.signature);
}

function isFillRange(value: unknown) {
  return isRecord(value) && nullableString(value.minPrice) && nullableString(value.maxPrice)
    && isString(value.minQuantity) && isString(value.maxQuantity);
}

function isGraphNode(value: unknown) {
  const bracketStatus = (status: unknown) => oneOf(status, "INACTIVE", "ACTIVE", "FILLED", "CANCELLED", "NOT_PRESENT");
  return isRecord(value) && count(value.id) && isString(value.levelPrice)
    && [value.visitedHigh, value.visitedLow, value.terminal].every((flag) => typeof flag === "boolean")
    && oneOf(value.entryStatus, "PENDING", "FILLED", "NOT_PRESENT")
    && oneOf(value.positionStatus, "FLAT", "OPEN", "CLOSED")
    && bracketStatus(value.stopStatus) && bracketStatus(value.tpStatus);
}

function isGraph(value: unknown) {
  return isRecord(value) && arrayOf(value.nodes, isGraphNode)
    && arrayOf(value.edges, (edge) => isRecord(edge) && count(edge.from) && count(edge.to)
      && oneOf(edge.direction, "UP", "DOWN"));
}

function hasResultShape(value: unknown, allowLegacyEvents = false): boolean {
  if (!isRecord(value)) return false;
  const { envelope, fillRanges, canonicalPaths, searchStats } = value;
  return value.schema === "fill-envelope-result/v1"
    && value.actualFillTruth === "UNKNOWN_FROM_OHLC"
    && oneOf(value.analysisStatus, "COMPLETE", "UNKNOWN_LIMIT", "INVALID_INPUT")
    && oneOf(value.modelOutcome, "DETERMINATE", "AMBIGUOUS", "UNKNOWN")
    && arrayOf(value.ambiguityKinds, (kind) => oneOf(kind, "ENTRY_FILL", "ENTRY_PRICE", "EXIT_ORDER", "EXIT_PRICE", "OPEN_AT_CLOSE", "PNL_RANGE"))
    && isRecord(envelope) && isString(envelope.terminalGrossPnlMin) && isString(envelope.terminalGrossPnlMax)
    && isRecord(fillRanges) && Object.values(fillRanges).every(isFillRange)
    && isWitness(value.worstWitness, allowLegacyEvents) && isWitness(value.bestWitness, allowLegacyEvents)
    && isRecord(canonicalPaths) && isPath(canonicalPaths.openHighLowClose, allowLegacyEvents) && isPath(canonicalPaths.openLowHighClose, allowLegacyEvents)
    && isRecord(searchStats) && count(searchStats.visitedStates) && count(searchStats.terminalStates)
    && arrayOf(value.assumptionsApplied, isString)
    && optional(value.validationErrors, (errors) => arrayOf(errors, isString))
    && optional(value.terminals, (terminals) => arrayOf(terminals, isSignature))
    && optional(value.eventGraph, isGraph)
    && optional(value.eventGraphOmitted, (omitted) => omitted === true);
}

export function isExportDocument(value: unknown): value is ExportDocument {
  return isRecord(value) && value.schema === EXPORT_SCHEMA
    && validateRequest(value.request).ok && hasResultShape(value.result);
}

export function isImportableResult(value: unknown): boolean {
  // Import discards the saved result and recomputes it from the validated request.
  return hasResultShape(value, true);
}
