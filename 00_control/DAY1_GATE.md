# P047 FillEnvelope — Day-1 / Pre-construction Gate

Date: 2026-12-12 GMT  
Coordinator: P047 construction coordinator (main-chat dispatched)  
Spec: PROJECT_BOOK.md 1.0.0 + IMPLEMENTATION_PLAN.md 1.0.0

## Verdict

**GO to T001.** The four-spec gate passes, the direct incumbent still does not implement the frozen differentiator, and the VM can run the planned stack. Construction must still prove the differentiator in code; if T005/T007 cannot produce and independently verify the non-monotonic witness, the project stops at that gate rather than shipping a two-path comparator.

## 1. Four-spec gate (Implementation Plan §1.2)

Local files in `~/workspace/verify/p047/` are non-empty and match Drive folder `1Ge3fWABto9W8TFvQijolBkT4RxmhYnww` by size and MD5:

| File | Bytes | SHA-256 (local) | Drive MD5 match |
|---|---:|---|---|
| PROJECT_BOOK.md | 30,667 | `7da6e0064aff9a184c90480d9664905823005b3bda292a384e1e0fec26371508` | yes |
| PROJECT_BOOK.docx | 54,536 | `39b6312445d54d71bf25fbd656f089d7a78208a129cb13ca19d0a5c05f4ed533` | yes |
| IMPLEMENTATION_PLAN.md | 34,857 | `45d43af93926c91f35eb97e9904dd59a35ceed75cbcb48cf1401dc8d0092d2c8` | yes |
| IMPLEMENTATION_PLAN.docx | 55,276 | `13c9e16ea64a7156de813d579f25dae3fede0c9287c48dc0549386c164aab031` | yes |

DOCX/Markdown alignment check (coordinator extraction of DOCX paragraph text): PROJECT_BOOK 49/49 Markdown headings present in DOCX; IMPLEMENTATION_PLAN 49/49 headings present. Key literals present in both formats: `SPEC_FROZEN`, `UNKNOWN_FROM_OHLC`, `UNKNOWN_LIMIT`, `100/100`, `verify:release`, `subbu-31/intrabar`.

FACTORY_INDEX registration (lines 306–313): P047 GO (86h), SPEC 1.0.0 FROZEN, T001–T016, dedup CLEAR, no P0003 pre-construction recheck listed for P047. The P0003 notes on lines 330/340 belong to P049/P050, not P047.

## 2. Incumbent / differentiation gate (Project Book §2.3, §11.2)

Direct neighbour checked live 2026-12-12: `subbu-31/intrabar` remains at 2 commits, 0 stars/forks, current commit `4b3eb5ac2a7f53b2b77ab236549538392248ed7e`. Its README still defines the engine over the two monotone paths O→H→L→C and O→L→H→C, explicitly states the entry-spawns-exits counterexample (+2/+2 monotone vs −3 non-monotone), and lists "Worst case over all continuous paths … enumeration of level sequences" under Extensions not shipped in v0.1.0.

Therefore P047's frozen differentiator remains open: finite critical-level reachable-state enumeration, non-monotonic post-entry OCO witness, interactive event graph, JSON evidence, and an independent tick-grid Oracle. No code or SPEC text may be copied from the neighbour (Apache-2.0); it is a boundary reference only.

Kill condition carried into construction: if the implementation degenerates to comparing only O-H-L-C and O-L-H-C, or T005/T007 cannot find and Oracle-verify `100 → 102 → 99 → 105 → 95 → 100` with envelope `[-3,+2]`, stop and report NO-GO for the differentiator. Do not paper over with UI.

## 3. Feasibility probes

- Critical-level state space is finite by construction: ≤7 levels, ≤3 order objects, visited-H/L flags, finite order states; `MAX_STATES=50_000` with `UNKNOWN_LIMIT` on overflow (Project Book §5.2, Plan §4.2).
- Independent Oracle is feasible: small integer price ranges, Python stdlib tick-by-tick BFS, no TS imports (Project Book §5.3, Plan T006).
- VM probe (coordinator, 2026-12-12): Node v24.22.1, npm 10.9.4, linux x64, git 2.43.0, Python 3.12.3, kernel 7.0.0-56-generic, MemTotal 8,189,844 kB, workspace disk 46G free. Matches Plan §1.3/§1.4 families (Node 24.x target). T001 must re-probe in its own session and freeze exact dependency versions.

## 4. Gate-to-spec anchoring

See `00_control/GATE_MATRIX.md`. Every acceptance gate cites Project Book / Plan sections; a gate that passes only its own narrowed definition does not count (P030/P031 lesson).
