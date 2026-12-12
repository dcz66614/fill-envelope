# T014B fix log

T013 round-2 R5 (P2) concerns the length of the FE-A worst witness. All checks ran on `p047-t014b` with `npm_config_cache=/home/hatch/workspace/tmp-cache/npm` and `TMPDIR=/home/hatch/workspace/tmp-cache/tmp`.

## Fail-before

With the regression assertions in place and the comparator still at `a849e3b`, this command exited with status 1.

```sh
npm test -- --run tests/core/search.test.ts -t 'selects the extreme witnesses by the turning-point rule'
```

Relevant Vitest output

```text
✓ reachability and envelopes > FE-C selects the extreme witnesses by the turning-point rule
× reachability and envelopes > FE-A selects the extreme witnesses by the turning-point rule
  → expected 26 to be 18 // Object.is equality

AssertionError: expected 26 to be 18 // Object.is equality
 ❯ tests/core/search.test.ts:108:47
    108|     expect(worstWitness.levelPath.length - 1).toBe(worstMoves);

Test Files  1 failed (1)
     Tests  1 failed | 1 passed | 31 skipped (33)
```

The FE-A witness passed the stop-at-97 and −3 P&L replay assertion before failing the move-count assertion.

## Coordinator decision

Book §5.2.6 (step 6 of §5.2) governs witness selection where its normative BFS shortest-witness rule conflicts with the synthetic example (合成示例) in §7.2. Book §2.2 step 5 also calls for the shortest reproducible witness.

The comparator starts with the fewest distinct narrative steps, counting the start, end, AT turns, and fills. It then prefers the fewest position moves, followed by the lexicographically largest AT turning sequence. A longer sequence wins when one is a prefix of the other. A full tie retains DFS discovery order.

## Replay results

The selected FE-C worst witness is `100 → 102 → 95 → 105 → 100`. The stop fills at 99 during the descent to Low 95. The §7.2 witness turns at 99 before visiting High and Low. Both paths have six narrative points and replay to the same stop terminal at 99 with P&L −3. Counting adjacent moves in the current AT/BETWEEN grid (`levelPath.length - 1`), the selected path takes 24 moves and the §7.2 example takes 28. The best witness is `100 → 105 → 95 → 100` and replays to a take-profit at 104 with P&L 2. The envelope `[-3, 2]` matches §7.2 exactly.

The selected FE-A worst witness is `100 → 96 → 104 → 101` and takes 18 moves. The prior witness `100 → 97 → 104 → 96 → 101` takes 26 moves. Both paths have five narrative points and replay to the same stop terminal at 97 with P&L −3.

## Verification

All gates passed with the environment above. `npm run typecheck` completed successfully, `npm test -- --run` passed 234 tests, `python3 oracle/tick_grid_oracle.py --self-test` passed 10 checks, `npm run test:e2e` passed 15 tests, and `npm run build` completed successfully.
