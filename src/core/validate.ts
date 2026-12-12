import { isPriceScale, parsePrice, parseQuantity } from "./price";
import type { FrozenAssumptions, OrderSide, ParsedBar, ParsedBracket, ParsedRequest, ParsedScenario } from "./types";

export const FROZEN_ASSUMPTIONS: Readonly<FrozenAssumptions> = Object.freeze({
  intrabarPath: "CONTINUOUS_NO_GAPS",
  limitTouch: "ASSUME_FULL_FILL",
  partialFills: "DISABLED",
  fees: "ZERO",
  slippage: "ZERO",
});

type ValidationResult =
  | { ok: true; errors: []; parsed: ParsedRequest }
  | { ok: false; errors: string[]; parsed: null };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function rejectUnknownKeys(record: Record<string, unknown>, allowed: readonly string[], path: string, errors: string[]) {
  for (const key of Reflect.ownKeys(record)) {
    if (typeof key === "string" && allowed.includes(key)) continue;
    errors.push(`${path}.${String(key)} is not allowed.`);
  }
}

function readId(value: unknown, path: string, errors: string[]): string | null {
  if (typeof value === "string" && value.trim() !== "") return value;
  errors.push(`${path} must be a nonempty string.`);
  return null;
}

function readPrice(value: unknown, scale: number | null, path: string, errors: string[]): bigint | null {
  if (scale === null) return null;
  const units = parsePrice(value, scale);
  if (units !== null && units > 0n) return units;
  errors.push(`${path} must be a positive decimal string exactly representable at priceScale.`);
  return null;
}

function readQuantity(value: unknown, path: string, errors: string[]): bigint | null {
  const quantity = parseQuantity(value);
  if (quantity === null) errors.push(`${path} must be a positive integer string.`);
  return quantity;
}

function readBar(value: unknown, scale: number | null, errors: string[]): ParsedBar | null {
  if (!isRecord(value)) {
    errors.push("bar must be an object.");
    return null;
  }

  const id = readId(value.id, "bar.id", errors);
  const open = readPrice(value.open, scale, "bar.open", errors);
  const high = readPrice(value.high, scale, "bar.high", errors);
  const low = readPrice(value.low, scale, "bar.low", errors);
  const close = readPrice(value.close, scale, "bar.close", errors);

  if (open === null || high === null || low === null || close === null) return null;
  if (low > open || low > close || high < open || high < close) {
    errors.push("bar must satisfy low <= min(open, close) <= max(open, close) <= high.");
    return null;
  }
  return id === null || scale === null ? null : { id, open, high, low, close, priceScale: scale };
}

function readBracket(scenario: Record<string, unknown>, scale: number | null, errors: string[]): ParsedBracket {
  const bracket = scenario.bracket;
  if (!Object.hasOwn(scenario, "bracket")) return {};
  if (!isRecord(bracket)) {
    errors.push("scenario.bracket must be an object.");
    return {};
  }

  const allowed = ["stopPrice", "takeProfitPrice"] as const;
  rejectUnknownKeys(bracket, allowed, "scenario.bracket", errors);
  const parsed: ParsedBracket = {};
  for (const key of allowed) {
    if (!Object.hasOwn(bracket, key)) continue;
    const price = readPrice(bracket[key], scale, `scenario.bracket.${key}`, errors);
    if (price !== null) parsed[key] = price;
  }
  return parsed;
}

function readScenario(value: unknown, scale: number | null, errors: string[]): ParsedScenario | null {
  if (!isRecord(value)) {
    errors.push("scenario must be an object.");
    return null;
  }

  const bracket = readBracket(value, scale, errors);
  if (value.kind === "ACTIVE_POSITION") {
    rejectUnknownKeys(value, ["kind", "position", "bracket"], "scenario", errors);
    if (!isRecord(value.position)) {
      errors.push("scenario.position must be an object.");
      return null;
    }
    const position = value.position;
    rejectUnknownKeys(position, ["id", "side", "quantity", "entryPrice"], "scenario.position", errors);
    const id = readId(position.id, "scenario.position.id", errors);
    const quantity = readQuantity(position.quantity, "scenario.position.quantity", errors);
    const entryPrice = readPrice(position.entryPrice, scale, "scenario.position.entryPrice", errors);
    const side = position.side;
    if (side !== "LONG" && side !== "SHORT") {
      errors.push("scenario.position.side must be LONG or SHORT.");
      return null;
    }
    if (id === null || quantity === null || entryPrice === null) return null;
    return { kind: value.kind, position: { id, side, quantity, entryPrice }, bracket };
  }

  if (value.kind !== "PENDING_ENTRY") {
    errors.push("scenario.kind must be ACTIVE_POSITION or PENDING_ENTRY.");
    return null;
  }
  rejectUnknownKeys(value, ["kind", "entry", "bracket"], "scenario", errors);
  if (!isRecord(value.entry)) {
    errors.push("scenario.entry must be an object.");
    return null;
  }

  const { entry } = value;
  rejectUnknownKeys(entry, ["id", "type", "side", "quantity", "triggerPrice"], "scenario.entry", errors);
  const id = readId(entry.id, "scenario.entry.id", errors);
  const quantity = readQuantity(entry.quantity, "scenario.entry.quantity", errors);
  const { type, side } = entry;
  if ((id === "STOP" && bracket.stopPrice !== undefined)
      || (id === "TAKE_PROFIT" && bracket.takeProfitPrice !== undefined)) {
    errors.push(`scenario.entry.id duplicates the bracket order id ${id}.`);
  }
  if (side !== "BUY" && side !== "SELL") errors.push("scenario.entry.side must be BUY or SELL.");

  let triggerPrice: bigint | null = null;
  if (type === "MARKET") {
    if (Object.hasOwn(entry, "triggerPrice")) errors.push("MARKET entry must omit triggerPrice.");
  } else if (type === "LIMIT" || type === "STOP") {
    triggerPrice = readPrice(entry.triggerPrice, scale, "scenario.entry.triggerPrice", errors);
  } else {
    errors.push("scenario.entry.type must be MARKET, LIMIT or STOP.");
  }

  if (id === null || quantity === null || (side !== "BUY" && side !== "SELL")) return null;
  const order: { id: string; side: OrderSide; quantity: bigint } = { id, side, quantity };
  if (type === "MARKET") return { kind: value.kind, entry: { ...order, type, triggerPrice: null }, bracket };
  if ((type === "LIMIT" || type === "STOP") && triggerPrice !== null) {
    return { kind: value.kind, entry: { ...order, type, triggerPrice }, bracket };
  }
  return null;
}

export function validateRequest(request: unknown): ValidationResult {
  const errors: string[] = [];
  if (!isRecord(request)) return { ok: false, errors: ["Request must be an object."], parsed: null };
  if (request.schema !== "fill-envelope/v1") errors.push("schema must be fill-envelope/v1.");

  const assumptions = request.assumptions;
  const expected = Object.entries(FROZEN_ASSUMPTIONS);
  if (!isRecord(assumptions) || Reflect.ownKeys(assumptions).length !== expected.length
      || expected.some(([key, value]) => !Object.hasOwn(assumptions, key) || assumptions[key] !== value)) {
    errors.push("assumptions must match the frozen fill-envelope/v1 assumptions.");
  }

  const candidateScale = isRecord(request.bar) ? request.bar.priceScale : undefined;
  const scale = isPriceScale(candidateScale) ? candidateScale : null;
  if (scale === null) errors.push("bar.priceScale must be a power of 10 from 1 through 1000000000000000.");

  const bar = readBar(request.bar, scale, errors);
  const scenario = readScenario(request.scenario, scale, errors);
  if (errors.length || bar === null || scenario === null) return { ok: false, errors, parsed: null };
  return { ok: true, errors: [], parsed: { bar, scenario } };
}
