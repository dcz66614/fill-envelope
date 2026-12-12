# Generated FillEnvelope scenarios

`scenarios-100.json` contains 100 synthetic requests. S001 is the frozen FE-C counterexample. S002–S100 use Python's `random.Random(20261212)` and cover both directions, active positions and pending entries, all three entry types, and optional brackets. Bracket prices usually straddle the entry reference, with occasional arbitrary placements to exercise cases such as simultaneous Open eligibility.

SHA-256 for `scenarios-100.json` is `809be698dcd0b4a4af31ee892e83796f331676ffaaa00a7953d036ffd98ab5b2`.

Regenerate the fixture and checksum, then verify from the repository root.

```sh
python3 scripts/generate_scenarios.py
(cd fixtures/generated && sha256sum -c scenarios-100.sha256)
npm test -- --run tests/core/oracle-parity.test.ts
```
