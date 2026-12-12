# Model assumptions

The model enumerates continuous intrabar paths from Open that touch High and Low and end at Close. It assumes full fills on limit touches, zero fees and slippage, and no partial fills. Order activation and OCO cancellation follow the fill rules at Open and on subsequent crossings. Actual fills remain unknown from OHLC.

Search interleaves each critical price (AT) with a midpoint (BETWEEN) in the adjacent interval. A path can turn at that midpoint and return to a threshold from the other side, including when the excursion is smaller than one input price unit. Only AT positions can mark a visit to High or Low or end the bar at Close. A witness shows each position in its full path and the start, reversals, and end in its price sequence. The two canonical paths use monotone walks between AT levels.

The extreme witnesses use paths without repeated states and prefer ending at the first terminal. Ranking favors the fewest narrative points, counting the start, end, AT turns, and steps with fills. Each step counts once even if a fill coincides with a turn or an endpoint. AT turns are identified after removing consecutive duplicate prices from the AT-level subsequence. Ties favor the fewest position moves, then the lexicographically largest AT turning sequence, preferring the longer sequence when one is a prefix of the other. A full tie keeps the first path discovered in DFS order (up before down, Open stop branch before target branch).

Book §5.2.6 (step 6 of §5.2) specifies the normative BFS shortest-witness rule, also stated in §2.2 step 5. The FE-C witness in §7.2 is a synthetic example (合成示例). The selected FE-C worst witness turns at Low 95 and fills the stop at 99 during the descent. The §7.2 witness turns at 99. Both replay to the same stop terminal and P&L of −3. The FE-C envelope `[-3, 2]` matches §7.2 exactly.

If DFS reaches its candidate cap, BFS stops expanding each path at its first terminal and selects the first extreme it discovers in the same move order. That fallback ranks by shortest admissible distance. If DFS finishes without finding an extreme at a first terminal, the full search's shortest path to the extreme may pass an earlier legal Close. An intrabar path can continue past that Close before eventually recording the extreme.

## Order fills and terminal P&L

| Order type | Trigger and fill price |
| --- | --- |
| MARKET | An order active before the bar fills at Open. |
| STOP (stop-market) | Buy on an upward touch and sell on a downward touch. Execution is at the threshold intrabar, or at Open when the order is already triggered at Open. |
| LIMIT | Buy on a downward touch and sell on an upward touch. Execution is at the threshold intrabar, or at Open when the order is already executable there. A more favorable Open improves the modeled fill price. |

An eligible fill uses the full quantity and assumes enough counterparty liquidity. Entry fills activate bracket children prospectively. The first exit fill cancels its OCO sibling. If both exits are eligible at Open, the search branches over the possible first fills. An unfilled entry remains unfilled at Close. An open position is marked at Close for gross P&L. For a closed position, gross P&L is quantity times the signed difference between exit and entry prices. Both calculations omit fees and slippage.

## Exact input prices and analysis status

`priceScale` is a power of ten from 1 through 10¹⁵. Positive decimal price strings must be exactly representable at that scale. For example, at scale 100, `"102.25"` becomes 10225 integer units and `"102.251"` is invalid. Search positions use the doubled units described in [Architecture](ARCHITECTURE.md), while fill prices and P&L use the original scale.

Unsupported or malformed inputs return `INVALID_INPUT`. If the search would exceed 50,000 distinct states, it returns `UNKNOWN_LIMIT` with the visited-state count and an empty envelope. The application always reports `actualFillTruth: UNKNOWN_FROM_OHLC`, even when the model returns one terminal outcome.
