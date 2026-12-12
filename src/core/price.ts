const PRICE_SCALES: readonly number[] = Array.from({ length: 16 }, (_, exponent) => 10 ** exponent);

export function isPriceScale(value: unknown): value is number {
  return typeof value === "number" && PRICE_SCALES.includes(value);
}

export function parsePrice(value: unknown, scale: number): bigint | null {
  return isPriceScale(scale) ? parseDecimalUnits(value, BigInt(scale)) : null;
}

export function parsePrice2(value: unknown, scale: number): bigint | null {
  return isPriceScale(scale) ? parseDecimalUnits(value, 2n * BigInt(scale)) : null;
}

function parseDecimalUnits(value: unknown, scale: bigint): bigint | null {
  if (typeof value !== "string") return null;

  const match = /^(-?)([0-9]+)(?:\.([0-9]+))?$/.exec(value);
  if (!match || match[0] !== value) return null;

  const [, sign, whole, fraction = ""] = match;
  const divisor = 10n ** BigInt(fraction.length);
  const scaled = BigInt(whole + fraction) * scale;
  if (scaled % divisor !== 0n) return null;

  const units = scaled / divisor;
  return sign === "-" ? -units : units;
}

export function parseQuantity(value: unknown): bigint | null {
  if (typeof value !== "string" || value === "" || /[^0-9]/.test(value)) return null;
  const quantity = BigInt(value);
  return quantity > 0n ? quantity : null;
}

export function formatPrice(units: bigint, scale: number): string {
  const magnitude = units < 0n ? -units : units;
  const divisor = BigInt(scale);
  const sign = units < 0n ? "-" : "";
  const whole = (magnitude / divisor).toString();
  const remainder = magnitude % divisor;
  if (remainder === 0n) return sign + whole;

  const digits = String(scale).length - 1;
  const fraction = remainder.toString().padStart(digits, "0").replace(/0+$/, "");
  return `${sign}${whole}.${fraction}`;
}

export function formatPrice2(price2: bigint, scale: number): string {
  // 1 / (2 * scale) = 5 / (10 * scale). Keep the entire conversion exact.
  return formatPrice(5n * price2, 10 * scale);
}
