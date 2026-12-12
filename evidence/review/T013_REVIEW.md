VERDICT: FAIL

P0 1 · P1 3 · P2 3 · P3 0

# T013 independent review

Reviewed branch `p047-t013` at `7bb6e17` against the frozen Book and Plan in `~/workspace/verify/p047` and the establishment Gate Matrix. Severity follows Plan §9. Release is blocked. A valid FE-C variant loses a reachable stop, so even a COMPLETE result can have the wrong minimum. No product or existing test files changed.

## Findings

| ID | Severity | File and line | Description and anchor | Repro |
|---|---|---|---|---|
| R1 | P0 | src/core/critical-levels.ts:19–28, src/core/search.ts:49–58, src/core/transitions.ts:116–120 | The graph misses a reversal that returns to a newly active threshold before touching its neighbor. This changes the envelope, fill ranges and model outcome. Book §§4.2–4.4, 5.2, 9.3, Plan T005 | Run BUY-2-1 and SELL-2-1 below. |
| R2 | P1 | oracle/tick_grid_oracle.py:41–50,123–143 | Adjacent integer ticks leave no interior turn between consecutive ticks. The Oracle can confirm R1 on wider intervals but also certify the same wrong result on narrower ones. Book §5.3, Plan T006 continuous coverage | Compare BUY-1-1 with BUY-1-10 and their SELL mirrors. |
| R3 | P1 | src/core/price.ts:1–17, src/core/validate.ts:151–153, tests/core/validate.test.ts:55–57 | The implementation adds a six-place ceiling and rejects redundant fractional zeros even when conversion is exact. The test enforces the undocumented ceiling. Book §4.1, Plan §4.1 and T002 | FE-C with scale 10000000 or with open "100.00" at scale 1. Both must retain the FE-C result. |
| R4 | P1 | src/core/validate.ts:83–112, src/io/json.ts:41–43 | A mutually exclusive position and entry can coexist in accepted JSON. The selected branch silently discards the other exposure and reports COMPLETE. Book §4.1, Plan §4.1 and T002 | In FE-C add FE-A's position as scenario.position without removing entry. Run mixed below. Expect INVALID_INPUT. |
| R5 | P2 | src/core/envelope.ts:90–98,118–151, tests/core/search.test.ts:94–105 | The turning-point comparison outranks path length. A longer path wins for the very same terminal. Book §§4.4, 5.2, Plan T005 | FE-A worst uses 13 moves, P2 reaches the same stop at 97 with both extrema and Close in 9 moves. |
| R6 | P2 | src/ui/WitnessPanel.tsx:23–28,50–55 | Matching by first equal price places a later stop on the entry step. The event list remains ordered. Book §§6.1–6.2, Plan T010 | FE-C with stop 102, no target, scale 10. Select P1 then STOP_FILLED. Marker indices below should be 1 and 3. |
| R7 | P2 | tests/e2e/app.spec.ts:60–70,85–108 | Five presets stop at display and screenshot. Only FE-C exercises download and reimport. Gate Matrix T012, Book §6.2, Plan T012 | Run test:e2e and inspect the FE-A/B/D/E/F loop. No export click or downloaded JSON assertion runs for those cases. |

## Reproduction and observed outputs

Run from the repository root. The script bundles the reviewed modules into a temporary file and calls Python independently for the grid comparisons. It prints observations on this revision and asserts replay, repeatability and forged-truth rejection.

```sh
export npm_config_cache=/home/hatch/workspace/tmp-cache/npm
export TMPDIR=/home/hatch/workspace/tmp-cache/tmp
node_modules/.bin/esbuild evidence/review/repro/boundary.mjs --bundle --platform=node --format=esm --outfile="$TMPDIR/t013-review.mjs"
node "$TMPDIR/t013-review.mjs"
```

Each label gives entry side, target distance in price units and scale. The two bounds after the model outcome come from TS.

```text
BUY-2-1 COMPLETE DETERMINATE 2/2 grid 0/2
BUY-1-1 COMPLETE DETERMINATE 1/1 grid 1/1
BUY-1-10 COMPLETE DETERMINATE 1/1 grid 0/1
markers 100,102,105,102,100,95,100 [ 1, 1 ]
SELL-2-1 COMPLETE DETERMINATE 2/2 grid 0/2
SELL-1-1 COMPLETE DETERMINATE 1/1 grid 1/1
SELL-1-10 COMPLETE DETERMINATE 1/1 grid 0/1
{"priceScale":10000000} INVALID_INPUT UNKNOWN /
{"open":"100.00"} INVALID_INPUT UNKNOWN /
mixed COMPLETE AMBIGUOUS -3/2
FE-A worst 100,97,100,101,103,104,103,101,100,97,96,97,100,101 P2 100,97,96,97,100,101,103,104,103,101 -3
UNKNOWN_LIMIT { visitedStates: 2, terminalStates: 0 } { terminalGrossPnlMin: '', terminalGrossPnlMax: '' }
replay and repeat 100
tie [ 'EXIT_ORDER' ] [ 'STOP', 'TAKE_PROFIT' ]
forged truth rejected
```

### Why the missing terminal is legal

R1 changes only FE-C's stop from 99 to 102. Follow **100 → 102 → 103 → 102 → 105 → 95 → 100**. The rising touch enters long at 102. The newly active sell stop is touched from above on the return to 102, cancelling 104 before High. PnL is zero. Going straight to High earns two. Both exits must have quantity range [0,1] and the model must be AMBIGUOUS with bounds [0,2]. The mirror enters short at 98, turns at 97, stops at 98, then visits 95, 105 and 100.

From 102 the next higher graph node is already the target. Moving directly down from 102 fails the strict previous-price test. The excursion therefore cannot be erased without losing an event. This failure precedes state deduplication. Equal trigger prices are accepted and the frozen contract contains no exclusion for them.

For R2 put the target at 103 and turn at 102.5. Continuous interpolation allows this turn even when input prices are integers. Refining the representation to tenths leaves the economic request unchanged. Python then discovers zero, while TS still misses it. The raw integer BFS satisfies the tick traversal requirement. Its use as complete continuous evidence needs an additional check. Add these cases outside the pinned 100, test invariance under scale refinement and model interior reversals explicitly, for example with an interior representative between neighboring thresholds. Preserve the seven critical prices and emit a replayable turn.

For R3, scale 10^7 is a safely representable power of ten. Both failures occur before search. Review the hardcoded million scale in EventGraph.tsx:27–29 and WitnessPanel.tsx:14–18 when expanding support. R4 concerns two recognized, incompatible fields. The frozen schema does not expressly ban all extension metadata.

For R5, FE-A's shorter route also has fewer turning points. Rank shortest witnesses to each terminal before applying the stable lexicographic rule. Preserve the required FE-C example. For R6, retain event step indices during replay so a same-step cancellation and a later return can be distinguished.

## Gates rerun

With the exports above, all four commands passed on the reviewed revision.

| Command | Observed |
|---|---|
| `npm run typecheck` | exit 0 |
| `npm test -- --run` | 208/208 in 10 files, including all 100 parity comparisons |
| `python3 oracle/tick_grid_oracle.py --self-test` | 6/6 including Open tie and exact decimal units |
| `npm run test:e2e` | 9/9 Chromium in 23.0 s on retry with local server access and DEBUG=pw:webserver. The first sandboxed webServer startup exited 1. |

Parity compares sorted full terminal signatures, both bounds and all order ranges, checks the fixture digest and keeps S001 identical to FE-C (tests/core/oracle-parity.test.ts:31–90). Generator seed 20261212 and scale 1 are fixed (scripts/generate_scenarios.py:10,63,78). These checks meet the numerical T007 sample gate. They cannot establish coverage of all continuous turns. The existing replay helper also shares the core transition function, so replay success establishes internal consistency only.

## Verified behavior and limits

- **Search and key.** Critical levels are clipped, sorted, deduplicated and linked in both directions. Search records High and Low at Open and on arrival, requires both at Close and continues exploring after a possible terminal (search.ts:17–62). Every crossing to another critical level must pass through intervening thresholds. R1 breaks the additional assumption that all returns within one interval are inert. The key (state-key.ts:3–8) includes level, both flags, every lifecycle status, both BigInt prices and exit kind. Null cannot collide with a decimal integer. For a fixed request, order identities and quantities are constant and event order follows entry then one exit then cancellation. I found no independent key collision. Graph edges include revisits and cycles. IDs preserve distinct states even though displayed nodes omit execution prices.
- **Transitions.** transitions.ts:24–100 resolves MARKET and eligible gap orders at Open, activates children after entry and branches on both eligible exits. A flat Open tie at 100 yields two different exit kinds even with equal PnL. Each branch cancels its sibling. Canonical paths consistently use the first Open branch. Opposite intrabar exit directions cannot both cross on a single directed edge. Same-direction child touches at entry can fill immediately. Earlier thresholds are not retroactively filled. BUY/SELL and LONG/SHORT reverse direction as required.
- **Precision and validation.** Core prices, quantities and signed PnL use BigInt. Formatting strips trailing fractional zeros and preserves signs. At scale 100, 90071992547409937.12 parsed to 9007199254740993712 units. The script's MARKET bracket with quantity 10^24 produced bounds −10^24 and 4×10^24. Exponent, leading plus, leading space, trailing dot and .5 returned null. Numeric bar ID and closes 94/106 failed. A flat 100 bar completed with zero and historical entry 200 outside FE-A completed with bounds [−103,−97]. Neither a quantity ceiling nor an in-bar historical cost is specified. Validation requires positive prices and rejects extra assumptions. Other unknown properties can survive import and export.
- **Witnesses and bounds.** FE-C gives both canonical paths +2 and worst 100 → 102 → 99 → 105 → 95 → 100 at −3. DFS excludes repeated states and stops at first terminal, unlike search. If no extreme candidate survives or the candidate cap is reached, BFS parents recover a real path, potentially through another terminal. The fallback does not guarantee the DFS tie rule. No signature or event divergence appeared across 200 extreme replays. All 100 repeated serializations were byte-identical. For reached terminals, envelope.ts:179–233 counts zero quantity on missing fills, excludes missing prices from extrema and gives null prices when never filled. Distinct signatures drive ambiguity even on equal PnL. FE-C with internal cap 2 returned UNKNOWN_LIMIT with two visited states, no terminals, empty bounds, ranges and witnesses.
- **Worker and IO.** One lazy Worker construction (client.ts:6), pending ID map, duplicate rejection and error handling (protocol.ts:48–103). No worker network or persistence calls found. App.tsx:46–65,73–93 marks edited results stale and disables export. json.ts:5–43 sorts keys recursively and imports only a validated request. A forged result truth was rejected. Imported results are discarded and recomputed, so forged witness contents do not reach the graph. No app crash or truth upgrade was observed in the cases checked. This was a functional review of ordinary JSON and malformed fields, with no resource-exhaustion testing. Graph and witness axes explicitly say event steps. Graph depth is BFS distance, not elapsed market time.
