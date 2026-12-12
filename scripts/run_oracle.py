#!/usr/bin/env python3
"""Run the tick-grid oracle on a fixture batch and report result counts."""

import argparse
import json
from pathlib import Path
import subprocess
import sys


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--fixtures", type=Path, required=True)
    parser.add_argument("--out", type=Path)
    args = parser.parse_args()

    oracle = Path(__file__).resolve().parents[1] / "oracle" / "tick_grid_oracle.py"
    batch = subprocess.run(
        [sys.executable, "-I", str(oracle), "--batch", str(args.fixtures)],
        stdout=subprocess.PIPE,
        text=True,
        encoding="utf-8",
    )
    if batch.returncode:
        return batch.returncode

    results = json.loads(batch.stdout)
    terminals = sum(len(item["result"]["terminals"]) for item in results)
    if args.out is None:
        sys.stdout.write(batch.stdout)
    else:
        args.out.write_text(batch.stdout, encoding="utf-8")
    print(f"Oracle: {len(results)} scenarios, {terminals} terminal signatures", file=sys.stderr)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
