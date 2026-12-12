# FillEnvelope tick-grid oracle

The Python standard-library oracle implements the written fill contract independently. It uses a breadth-first search over every adjacent half-unit price tick (one step on the doubled request grid). The TypeScript core uses critical levels and their intervening midpoints. The oracle has no TypeScript imports or runtime dependencies and is intended for small tick ranges.

Run from the repository root with Python 3.10 or later.

```sh
python3 oracle/tick_grid_oracle.py --self-test
python3 oracle/tick_grid_oracle.py --request fixtures/presets/FE-C.json
python3 oracle/tick_grid_oracle.py --batch fixtures/generated/scenarios-100.json
python3 scripts/run_oracle.py --fixtures fixtures/generated/scenarios-100.json
```

Batch input is an array of objects with `id` and `request` fields. The runner writes result JSON to stdout and counts to stderr. Pass `--out <file>` to write the JSON to a file. The oracle expects valid FillEnvelope requests and exits with code 2 for malformed JSON or a price that cannot be represented at the given scale.
