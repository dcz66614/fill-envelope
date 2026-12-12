# P047 Gate Matrix — acceptance gates anchored to frozen spec sections

Rule: a task is done only when the coordinator re-runs its acceptance commands on disk and the gate definition equals the cited spec requirement. Passing a narrower self-defined test is not a pass.

| Task | Gate (must equal spec) | Spec anchor | Coordinator re-run |
|---|---|---|---|
| T001 | Real VM environment recorded; exact versions locked; `npm ci`, typecheck, build pass | Plan §1.3, §1.4, T001 | re-run env probes + npm ci/typecheck/build |
| T002 | Invalid OHLC/order/price inputs rejected; valid inputs convert to BigInt fixed-point; no float price/PnL comparisons | Book §4.1–§4.2, §7; Plan §4.1, T002 | typecheck + validate tests; grep core for Number price math |
| T003 | Critical levels sorted/deduped/clipped to [L,H]; adjacent levels have no missing critical threshold; >7 levels rejected | Book §5.2, §4.1; Plan T003 | critical-levels tests |
| T004 | MARKET at Open; STOP gap fills at Open; LIMIT improvement at Open; directional triggers; bracket inactive before entry; OCO one side only | Book §4.2–§4.3; Plan T004 | transitions tests incl. mirror cases |
| T005 | BFS terminals all visited H and L and end at C; non-monotonic witness `100→102→99→105→95→100` found; envelope `[-3,+2]`; state cap returns UNKNOWN_LIMIT with no partial envelope | Book §2.2, §5, §9.2; Plan T005 | search tests; replay witnesses; force cap case |
| T006 | Oracle is tick-by-tick BFS in Python stdlib; imports no TS core and copies no TS state compression | Book §5.3; Plan T006 | oracle self-test; inspect imports |
| T007 | 100/100 scenarios: terminal signatures, PnL bounds, per-order price/quantity ranges identical TS vs Oracle; fixed seed + fixture SHA recorded | Book §9.3; Plan T007 | parity test + run_oracle; recompute fixture SHA |
| T008 | Exactly one Dedicated Worker; requestId correlation; worker has no network/persistence side effects | Book §7.4, §8; Plan §4.3, T008 | worker tests; count Worker constructions |
| T009 | Form loads FE-A–FE-F and legal manual input; stale marking on edit; no remote chart/font assets | Book §6; Plan T009 | UI tests + screenshot |
| T010 | Event graph/witnesses match JSON; x-axis labelled event steps, never fake time | Book §6.2; Plan T010 | event-graph tests + screenshot |
| T011 | Export/import round-trip preserves inputs, assumptions, results, witnesses; actualFillTruth stays UNKNOWN_FROM_OHLC | Book §7.2, §10; Plan §4.2, T011 | io + panel tests; inspect exported JSON |
| T012 | FE-A–FE-F full browser flow input→worker→result→export; no core console errors | Book §6, §9.3; Plan T012 | typecheck, full tests, e2e, build |
| T013 | Independent reviewer (different session/model than builder) checks algorithm boundary, state dedup, OCO, precision, Oracle independence with file/line findings | Plan T013, §9 | re-run reviewer's repro commands |
| T014 | Every T013 blocker fixed with before/after regression; no test deleted, no gate lowered | Plan T014, §8.3 | full typecheck/tests/e2e |
| T015 | p95 ≤100ms core; 100 scenarios ≤5s; offline run works; zero telemetry/external requests; dependency SPDX list complete | Book §9.3, §10; Plan T015 | build + verify:release; offline browser run; network log |
| T016 | npm ci + typecheck + tests + e2e + build + verify:release + sha256sum -c all pass; review packs cover all source; ZIP/manifest/commit consistent | Book §12; Plan §10, §12, T016 | full command set from clean copy; extract-compare packs |

Cross-cutting invariants (Book §9.3, Plan §6.2): OCO both-sides-filled = 0; pre-entry child fills = 0; UNKNOWN_FROM_OHLC never upgraded; same input → byte-identical semantic output; UNKNOWN_LIMIT never returns a partial envelope.
