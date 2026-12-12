import type { ParsedRequest } from "./types";

export const MAX_CRITICAL_LEVELS = 7;

export interface CriticalLevels {
  prices: bigint[];
  openIndex: number;
  highIndex: number;
  lowIndex: number;
  closeIndex: number;
  neighbors: number[][];
}

export function buildCriticalLevels(
  bar: ParsedRequest["bar"],
  thresholds: readonly bigint[],
): CriticalLevels | null {
  const { open, high, low, close } = bar;
  const inRange = thresholds.filter(price => price >= low && price <= high);
  const prices = [...new Set([low, open, high, close, ...inRange])];
  if (prices.length > MAX_CRITICAL_LEVELS) return null;

  prices.sort((a, b) => a < b ? -1 : a > b ? 1 : 0);
  const neighbors = prices.map((_, index) => {
    const adjacent: number[] = [];
    if (index + 1 < prices.length) adjacent.push(index + 1);
    if (index > 0) adjacent.push(index - 1);
    return adjacent;
  });

  return {
    prices, neighbors,
    openIndex: prices.indexOf(open),
    highIndex: prices.length - 1,
    lowIndex: 0,
    closeIndex: prices.indexOf(close),
  };
}

export function criticalLevelsFor({ bar, scenario }: ParsedRequest): CriticalLevels | null {
  const { stopPrice, takeProfitPrice } = scenario.bracket;
  const entryTrigger = scenario.kind === "PENDING_ENTRY" ? scenario.entry.triggerPrice : null;
  const thresholds = [entryTrigger, stopPrice, takeProfitPrice].filter(price => typeof price === "bigint");
  return buildCriticalLevels(bar, thresholds);
}

export interface PositionGrid extends Pick<CriticalLevels, "openIndex" | "highIndex" | "lowIndex" | "closeIndex"> {
  prices2: bigint[];
}

export function positionGridFor(levels: CriticalLevels): PositionGrid {
  const prices2: bigint[] = [];
  for (const [i, price] of levels.prices.entries()) {
    if (i > 0) prices2.push(levels.prices[i - 1] + price);
    prices2.push(2n * price);
  }
  return {
    prices2,
    openIndex: 2 * levels.openIndex,
    highIndex: 2 * levels.highIndex,
    lowIndex: 2 * levels.lowIndex,
    closeIndex: 2 * levels.closeIndex,
  };
}
