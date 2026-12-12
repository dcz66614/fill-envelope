export function priceAxis(prices: bigint[], top: number, bottom: number) {
  let low = prices[0];
  let high = prices[0];
  for (const price of prices) {
    if (price < low) low = price;
    if (price > high) high = price;
  }
  const span = high - low;
  // Convert the normalized ratio to Number only for SVG pixel placement.
  return (price: bigint) => span === 0n
    ? (top + bottom) / 2
    : top + Number((high - price) * 10_000n / span) / 10_000 * (bottom - top);
}
