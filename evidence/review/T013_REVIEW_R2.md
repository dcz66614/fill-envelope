VERDICT: PASS

P0 0 · P1 0 · P2 1 · P3 0

# T013 independent re-review after T014

Reviewed `p047-t013r2` at `765af96`. R1–R4 are closed and no P0/P1 remains. The one residual P2 affects witness length. No new findings.

## Closure

| ID | Status | Evidence |
|---|---|---|
| R1 | CLOSED | Both BUY and SELL return COMPLETE / AMBIGUOUS with [0,2] for gap 2 and [0,1] for gap 1 at scales 1 and 10. The gap-1 stop can fill after a half-unit reversal. Stop and target ranges agree with the Oracle. |
| R2 | CLOSED | All six original boundary comparisons match. The five regression comparisons, 100 pinned cases and 219 additional comparisons pass. No spurious half-tick terminal observed. |
| R3 | CLOSED | FE-C at scale 10⁷ and separately with Open `100.00` at scale 1 both give [−3,2]. Exact 10¹⁵ and UI axis probes below pass. |
| R4 | CLOSED | Adding FE-A's position to FE-C returns INVALID_INPUT from public `analyzeEnvelope`. Raw import throws `scenario.position is not allowed.` Wrapped import and nested allowlists pass the regression suites. All six presets and 100 generated requests complete. |
| R5 | OPEN (P2) | FE-A still selects 26 moves when 18 suffice for the same terminal. T014 fixes ties within an AT sequence only. |
| R6 | CLOSED | FE-C with stop 102, no target and scale 10 emits P1 entry/stop steps 1 and 3. The chart marker regression passes. Open entry, exit and OCO cancellation all use step 0 on the flat tie. |
| R7 | CLOSED | Chromium passed all six preset download, switch, upload and recompute cases in `tests/e2e/app.spec.ts:121–173` plus the original nine tests. |

## Residual R5

`src/core/envelope.ts:90–96,124–130` compares AT turns before distance. This implements `docs/MODEL_ASSUMPTIONS.md:7`, but Book §§4.4 and 5.2 (step 6) and Plan T005 call for shortest witnesses. The FE-C example in §7.2 does not require the extra reversal on FE-A.

Run the script below on unmodified FE-A. The worst witness turns at 100 → 97 → 104 → 96 → 101. P2 goes 100 → 96 → 104 → 101, crossing the same stop at 97. On the same doubled grid these take 26 and 18 moves respectively. The script expands P2 and replays every edge. Both visit H and L, finish at C, and close the original long at 97 for −3. The extra eight moves affect presentation and exported evidence, with no change to bounds. Prefer shortest distance before comparing turns, retaining the required FE-C illustration separately if necessary.

## Additional probes

- Seed 470013 produced 210 valid random requests, 70 each at scales 1, 10 and 100. The generator samples active positions, MARKET, LIMIT and STOP entries, both directions, missing legs, tied thresholds, OHLC touches, flat bars and out-of-range prices. **0/210 mismatches** on unordered complete terminal signatures, both bounds and every fill range. Nine directed cases also matched, including the high-precision case. No failing request to minimize.
- Every half-tick walk interpolates to a continuous path within the bar. Execution thresholds are whole units. Between consecutive critical levels, a reversal can return to the same threshold without touching its neighbor. One interior representative preserves that order since no threshold lies inside. On every examined graph edge arriving BETWEEN, order states and extrema flags stayed unchanged. BUY LIMIT 99 from 100 on [99,101] waited through 99.5, filled at 99 and activated its equal stop there. LIMIT 98 remained pending. Entry at Open with stop at Close 100 fired at step 0. BUY at 101 turning at 101.5 before H 102 and SELL at 99 turning at 98.5 before L 98 both allowed [0,1].
- Replayed both extremes and both canonical walks on all 325 requests (106 fixtures plus 219 probes), checking adjacency, events including exact steps, extrema, final Close, signature membership and P&L. Replay uses core transitions. The independent Python comparison checks outcomes. FE-C retains worst 100 → 102 → 99 → 105 → 95 → 100 and best 100 → 105 → 95 → 100.
- Exercised the production no-candidate fallback at `src/core/envelope.ts:150–154` without lowering the 50,000 cap. O=L=100, H=102, C=101, BUY STOP 102, protective stop 100, no target. Every route from entry to stop passes a legal Close at 101 after both extrema. DFS ends there at −1. The full BFS parent chain 100 → 102 → 100 → 101 replays to −2 at the final Close. The cap-specific branch was not forced.
- At scale 10¹⁵, ordinary and doubled signed units around 10⁹⁵ round-trip exactly. With quantity 10²⁴ and a two-unit bar, a one-unit gain produces [0,1000000000]. The UI axis helper maps the actual witness to 100,75,50,25,50,25,0,25,50,75,100 pixels. This checks display arithmetic only. Browser gates used presets.
- Extra `extra:true` at root or in bar is accepted and ignored by analysis. Assumptions and scenario reject it (`src/core/validate.ts:47–64,86–125,152–171`). The model notes do not document this distinction. R4 concerns the scenario union.

## Reproduction and gates

Run from the root with the requested environment.

```sh
export npm_config_cache=/home/hatch/workspace/tmp-cache/npm
export TMPDIR=/home/hatch/workspace/tmp-cache/tmp
node_modules/.bin/esbuild evidence/review/repro/boundary.mjs --bundle --platform=node --format=esm --outfile="$TMPDIR/t013-review.mjs"
node "$TMPDIR/t013-review.mjs"
# Expected R4 exception above. Run the updated probes separately.
node_modules/.bin/esbuild evidence/review/repro2/check.mjs --bundle --platform=node --format=esm --outfile="$TMPDIR/check-r2.mjs"
node "$TMPDIR/check-r2.mjs"
```

The old script stops at mixed import. Its earlier marker output [1,1] uses `indexOf(price)`, which always finds the first 102. The new script reads actual event steps and uses doubled-unit replay.

| Gate | Result |
|---|---|
| `npm run typecheck` | PASS |
| `npm test -- --run` | PASS 234/234 across 11 files |
| `python3 oracle/tick_grid_oracle.py --self-test` | PASS 10/10 |
| `npm run test:e2e` | PASS 15/15 Chromium |
| `npm run build` | PASS |

Initial sandbox runs hit Python spawn EPERM in Vitest and a Playwright web server startup failure. Both commands passed on unrestricted rerun. Restored screenshots generated by Playwright. No product source changes.
