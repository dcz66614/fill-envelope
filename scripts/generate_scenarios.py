#!/usr/bin/env python3
"""Regenerate the fixed FillEnvelope parity scenarios and checksum."""

from hashlib import sha256
import json
from pathlib import Path
import random


ROOT = Path(__file__).resolve().parents[1]
SEED = 20261212
COUNT = 100


def random_request(rng, case_id, assumptions):
    opened = rng.randint(95, 105)
    high = opened + rng.randint(0, 8)
    low = opened - rng.randint(0, min(8, opened - 90))
    close = rng.randint(low, high)
    long = rng.choice((True, False))
    quantity = str(rng.randint(1, 3))

    if rng.choice((True, False)):
        reference = rng.randint(low - 2, high + 2)
        scenario = {
            "kind": "ACTIVE_POSITION",
            "position": {
                "id": "POSITION-1", "side": "LONG" if long else "SHORT",
                "quantity": quantity, "entryPrice": str(reference),
            },
        }
    else:
        kind = rng.choices(("MARKET", "LIMIT", "STOP"), weights=(2, 4, 4))[0]
        entry = {
            "id": "ENTRY-1", "type": kind, "side": "BUY" if long else "SELL",
            "quantity": quantity,
        }
        reference = opened
        if kind != "MARKET":
            reference = rng.randint(low - 2, high + 2)
            entry["triggerPrice"] = str(reference)
        scenario = {"kind": "PENDING_ENTRY", "entry": entry}

    if rng.random() < 0.8:
        if rng.random() < 0.85:
            direction = 1 if long else -1
            stop = reference - direction * rng.randint(1, 8)
            take_profit = reference + direction * rng.randint(1, 8)
        else:
            stop = rng.randint(low - 2, high + 2)
            take_profit = rng.randint(low - 2, high + 2)
        fields = rng.choices(
            (("stopPrice", "takeProfitPrice"), ("stopPrice",), ("takeProfitPrice",)),
            weights=(8, 1, 1),
        )[0]
        prices = {"stopPrice": stop, "takeProfitPrice": take_profit}
        scenario["bracket"] = {field: str(prices[field]) for field in fields}

    return {
        "schema": "fill-envelope/v1",
        "bar": {
            "id": case_id, "open": str(opened), "high": str(high),
            "low": str(low), "close": str(close), "priceScale": 1,
        },
        "scenario": scenario,
        "assumptions": assumptions,
    }


def positive_integer_string(value):
    return isinstance(value, str) and value.isascii() and value.isdecimal() and int(value) > 0


def check_request(request, assumptions):
    assert request["schema"] == "fill-envelope/v1"
    assert request["assumptions"] == assumptions
    bar = request["bar"]
    assert bar["id"] and bar["priceScale"] == 1
    assert all(positive_integer_string(bar[key]) for key in ("open", "high", "low", "close"))
    opened, high, low, close = (int(bar[key]) for key in ("open", "high", "low", "close"))
    assert 90 <= low <= min(opened, close) <= max(opened, close) <= high
    assert 95 <= opened <= 105 and high - opened <= 8 and opened - low <= 8

    scenario = request["scenario"]
    if scenario["kind"] == "ACTIVE_POSITION":
        order = scenario["position"]
        assert order["side"] in ("LONG", "SHORT")
        assert positive_integer_string(order["entryPrice"])
    else:
        assert scenario["kind"] == "PENDING_ENTRY"
        order = scenario["entry"]
        assert order["side"] in ("BUY", "SELL")
        if order["type"] == "MARKET":
            assert "triggerPrice" not in order
        else:
            assert order["type"] in ("LIMIT", "STOP")
            assert positive_integer_string(order["triggerPrice"])
            assert low - 2 <= int(order["triggerPrice"]) <= high + 2
        assert order["id"] not in ("STOP", "TAKE_PROFIT")
    assert order["id"] and positive_integer_string(order["quantity"])
    assert 1 <= int(order["quantity"]) <= 3

    bracket = scenario.get("bracket", {})
    assert bracket.keys() <= {"stopPrice", "takeProfitPrice"}
    assert all(positive_integer_string(price) for price in bracket.values())


def main():
    first = json.loads((ROOT / "fixtures" / "presets" / "FE-C.json").read_text(encoding="utf-8"))
    assumptions = first["assumptions"]
    rng = random.Random(SEED)
    cases = [{"id": "S001", "request": first}]
    for index in range(2, COUNT + 1):
        case_id = f"S{index:03}"
        cases.append({"id": case_id, "request": random_request(rng, case_id, assumptions)})
    for case in cases:
        try:
            check_request(case["request"], assumptions)
        except AssertionError as error:
            raise ValueError(f"Invalid generated request {case['id']}") from error

    directory = ROOT / "fixtures" / "generated"
    directory.mkdir(parents=True, exist_ok=True)
    filename = f"scenarios-{COUNT}.json"
    encoded = (json.dumps(cases, indent=2) + "\n").encode("utf-8")
    digest = sha256(encoded).hexdigest()
    (directory / filename).write_bytes(encoded)
    (directory / f"scenarios-{COUNT}.sha256").write_bytes(f"{digest}  {filename}\n".encode("ascii"))
    print(f"Generated {len(cases)} scenarios with seed {SEED}")
    print(f"{digest}  {filename}")


if __name__ == "__main__":
    main()
