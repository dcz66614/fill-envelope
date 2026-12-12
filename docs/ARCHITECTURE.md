# Architecture

| Area | Responsibility |
| --- | --- |
| [Core](../src/core/) | Validates the request, builds the position grid, applies order transitions, searches reachable states, and aggregates terminals into fill ranges, a P&L envelope, and path witnesses. The public entry point is `analyzeEnvelope`. |
| [Worker](../src/worker/) | A single dedicated worker handles `ANALYZE` messages. The protocol echoes the request ID in `RESULT` or `ERROR`. Vite inlines the worker so a loaded production page can start it offline. |
| [UI](../src/ui/) | The React form accepts OHLC and orders or loads FE-A through FE-F. The result view displays the candle, envelope, reachable event graph, and witness steps. Steps represent event order. |
| [IO](../src/io/) | Versioned JSON schemas and local import/export for requests and evidence. Imports validate inputs for computation. Exports include the request, assumptions, and result. |
| [Oracle](../oracle/) | Independent standard-library Python implementation. It uses BFS across the full half-unit tick grid for small ranges. Parity tests compare terminal signatures, gross P&L bounds, and per-order price and quantity ranges on 100 pinned synthetic cases. |

## Search state

A state records the position index, High/Low visitation flags, entry and position status, stop and take-profit status, entry and exit fill prices in integer units, and exit kind. These fields form the deduplication key. The search processes Open before walking adjacent positions. A pending entry activates its children on fill. A filled exit cancels its OCO sibling. BFS records shortest parent paths on first discovery and separately tracks adjacency for witness selection.

A terminal snapshot is at Close after visiting both High and Low. The search can expand past a terminal snapshot because a continuous path can cross the Close price before ending there. Terminal aggregation uses realized gross P&L for exits, Close-marked gross P&L for open positions, and zero for unfilled entries. If the search exceeds the state budget, it returns `UNKNOWN_LIMIT`.

## Interior positions and doubled price units

The core parses decimal strings to exact `BigInt` units with `priceScale`. It sorts and deduplicates the in-range OHLC and order thresholds into at most seven critical prices. The position grid places an AT position at each critical price and a BETWEEN position in each adjacent open interval. For adjacent prices `a` and `b` in input price units, their AT positions are `2a` and `2b` and the midpoint is `a + b`, all measured in doubled units. A displayed grid price is the doubled value divided by `2 × priceScale`.

The interior representative lets a continuous path turn between thresholds and revisit a critical price from the other side, including in an interval one input unit wide. Only AT positions can mark a visit to High or Low, end a path at Close, or supply an intrabar threshold fill. Witnesses preserve the full replay path including BETWEEN positions, alongside a condensed turning sequence and fill events. See [Model assumptions](MODEL_ASSUMPTIONS.md) for witness ranking.
