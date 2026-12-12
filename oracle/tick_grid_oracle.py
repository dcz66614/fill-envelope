#!/usr/bin/env python3
"""Enumerate all reachable fills on a small half-unit tick grid."""

import argparse
from collections import deque
from dataclasses import dataclass
import json
from pathlib import Path
import re


def price_units(price, scale):
    if not re.fullmatch(r"-?[0-9]+(?:\.[0-9]+)?", price):
        raise ValueError(f"Invalid decimal price: {price!r}")
    whole, _, fraction = price.partition(".")
    numerator = int(whole + fraction) * scale
    units, remainder = divmod(numerator, 10 ** len(fraction))
    if remainder:
        raise ValueError(f"Price {price!r} is unrepresentable at scale {scale}")
    return units


def decimal_string(units, scale):
    if units is None:
        return None
    sign = "-" if units < 0 else ""
    whole, fraction = divmod(abs(units), scale)
    if fraction == 0:
        return f"{sign}{whole}"
    digits = str(fraction).zfill(len(str(scale)) - 1).rstrip("0")
    return f"{sign}{whole}.{digits}"


@dataclass(frozen=True)
class Order:
    id: str
    kind: str
    buys: bool
    trigger: int | None

    def fill_on(self, previous, tick):
        if self.kind == "MARKET":
            return tick if previous is None else None
        # Buy stops and sell limits trigger on upward moves.
        direction = 1 if self.buys == (self.kind == "STOP") else -1
        threshold = direction * self.trigger
        if previous is None:
            return tick if direction * tick >= threshold else None
        if direction * previous < threshold <= direction * tick:
            return self.trigger
        return None


@dataclass(frozen=True)
class Trade:
    # The request and this fill record determine every order and position status.
    # No entry price means pending and flat. An exit closes the position and
    # cancels any sibling. A pre-existing position starts with an entry price.
    entry: int | None
    exit_price: int | None = None
    exit_kind: str | None = None


def settle(trade, entry_order, exits, previous, tick):
    if trade.exit_kind is not None:
        yield trade
        return

    if trade.entry is None:
        entry_price = entry_order.fill_on(previous, tick)
        if entry_price is None:
            yield trade
            return
        trade = Trade(entry_price)

    # Entry is settled before checking newly active exits on the same move.
    # Taking either exit is sufficient to settle the OCO bracket.
    eligible = []
    for order in exits:
        exit_price = order.fill_on(previous, tick)
        if exit_price is not None:
            eligible.append(Trade(trade.entry, exit_price, order.id))
    yield from eligible or (trade,)


def analyze(request):
    bar = request["bar"]
    scale = bar["priceScale"]
    if type(scale) is not int or not re.fullmatch(r"10*", str(scale)):
        raise ValueError("priceScale must be a power of ten")
    opened, high, low, close = (
        2 * price_units(bar[field], scale) for field in ("open", "high", "low", "close")
    )

    scenario = request["scenario"]
    holding = scenario["kind"] == "ACTIVE_POSITION"
    initial = scenario["position" if holding else "entry"]
    buys = initial["side"] in ("LONG", "BUY")
    quantity = int(initial["quantity"])

    if holding:
        entry_order = None
        initial_trade = Trade(2 * price_units(initial["entryPrice"], scale))
    else:
        trigger = initial.get("triggerPrice")
        entry_order = Order(
            initial["id"], initial["type"], buys,
            2 * price_units(trigger, scale) if trigger is not None else None,
        )
        initial_trade = Trade(None)

    bracket = scenario.get("bracket", {})
    exits = [
        Order(order_id, kind, not buys, 2 * price_units(bracket[field], scale))
        for field, order_id, kind in (
            ("stopPrice", "STOP", "STOP"),
            ("takeProfitPrice", "TAKE_PROFIT", "LIMIT"),
        )
        if field in bracket
    ]

    # One tick is half a request unit, allowing a turn inside adjacent prices.
    # A queue item is (current tick, has visited High, has visited Low, fills).
    frontier = deque(
        (opened, opened == high, opened == low, trade)
        for trade in settle(initial_trade, entry_order, exits, None, opened)
    )
    seen = set(frontier)
    terminal_trades = set()
    while frontier:
        tick, visited_high, visited_low, trade = frontier.popleft()
        if visited_high and visited_low and tick == close:
            terminal_trades.add(trade)
            # A later return to Close can end with different fills.
        for neighbor in (tick + 1, tick - 1):
            if low <= neighbor <= high:
                for updated in settle(trade, entry_order, exits, tick, neighbor):
                    state = (
                        neighbor, visited_high or neighbor == high,
                        visited_low or neighbor == low, updated,
                    )
                    if state not in seen:
                        seen.add(state)
                        frontier.append(state)

    def format_tick(tick):
        # Executions and Close are at whole request units, so PnL is even too.
        return decimal_string(None if tick is None else tick // 2, scale)

    prices_by_order = {order.id: [] for order in exits}
    if entry_order is not None:
        prices_by_order[entry_order.id] = []
    pnls = []
    terminals = []
    for trade in terminal_trades:
        entry_filled = not holding and trade.entry is not None
        if entry_filled:
            prices_by_order[entry_order.id].append(trade.entry)
        if trade.exit_kind is not None:
            prices_by_order[trade.exit_kind].append(trade.exit_price)

        settlement = close if trade.exit_price is None else trade.exit_price
        pnl = 0 if trade.entry is None else quantity * (settlement - trade.entry)
        if not buys:
            pnl = -pnl
        pnls.append(pnl)
        terminals.append({
            "entryFilled": entry_filled,
            "entryPrice": format_tick(trade.entry),
            "exitKind": trade.exit_kind,
            "exitPrice": format_tick(trade.exit_price),
            "pnl": format_tick(pnl),
        })

    return {
        "terminals": sorted(terminals, key=lambda signature: json.dumps(signature, sort_keys=True)),
        "envelope": {
            "min": format_tick(min(pnls)),
            "max": format_tick(max(pnls)),
        },
        "fillRanges": {
            order_id: {
                "minPrice": format_tick(min(prices, default=None)),
                "maxPrice": format_tick(max(prices, default=None)),
                "minQuantity": str(quantity if len(prices) == len(terminals) else 0),
                "maxQuantity": str(quantity if prices else 0),
            }
            for order_id, prices in sorted(prices_by_order.items())
        },
    }


def reject_json_constant(token):
    raise ValueError(f"Invalid JSON constant: {token}")


def load_json(path):
    return json.loads(path.read_text(encoding="utf-8"), parse_constant=reject_json_constant)


def self_test():
    presets = Path(__file__).resolve().parents[1] / "fixtures" / "presets"
    cases = [
        ("FE-C", "-3", "2", {("STOP", "-3"), ("TAKE_PROFIT", "2")}),
        ("FE-A", "-3", "3", {("STOP", "-3"), ("TAKE_PROFIT", "3")}),
        ("FE-E", "-4", "-4", {("STOP", "-4")}),
        ("FE-F", "0", "0", {(None, "0")}),
    ]
    passed = True
    for case_id, minimum, maximum, outcomes in cases:
        result = analyze(load_json(presets / f"{case_id}.json"))
        observed = {(terminal["exitKind"], terminal["pnl"]) for terminal in result["terminals"]}
        ok = result["envelope"] == {"min": minimum, "max": maximum} and observed == outcomes
        print(f"{'PASS' if ok else 'FAIL'} {case_id}")
        if not ok:
            print(json.dumps(result, sort_keys=True))
        passed = passed and ok

    for side, trigger, target, maximum in (
        ("BUY", "102", "104", "2"),
        ("BUY", "102", "103", "1"),
        ("SELL", "98", "96", "2"),
        ("SELL", "98", "97", "1"),
    ):
        request = load_json(presets / "FE-C.json")
        request["scenario"]["entry"].update(side=side, triggerPrice=trigger)
        request["scenario"]["bracket"] = {"stopPrice": trigger, "takeProfitPrice": target}
        result = analyze(request)
        observed = {(terminal["exitKind"], terminal["pnl"]) for terminal in result["terminals"]}
        ok = result["envelope"] == {"min": "0", "max": maximum} and observed == {
            ("STOP", "0"), ("TAKE_PROFIT", maximum),
        }
        print(f"{'PASS' if ok else 'FAIL'} {side}-{maximum}-1")
        if not ok:
            print(json.dumps(result, sort_keys=True))
        passed = passed and ok

    # A market entry activates both exits at Open. Both are marketable.
    request = load_json(presets / "FE-C.json")
    request["scenario"]["entry"] = {"id": "ENTRY-1", "type": "MARKET", "side": "BUY", "quantity": "2"}
    request["scenario"]["bracket"] = {"stopPrice": "101", "takeProfitPrice": "99"}
    result = analyze(request)
    ok = {
        (terminal["exitKind"], terminal["entryPrice"], terminal["exitPrice"], terminal["pnl"])
        for terminal in result["terminals"]
    } == {("STOP", "100", "100", "0"), ("TAKE_PROFIT", "100", "100", "0")}
    ok = ok and all(
        result["fillRanges"][order_id] == {
            "minPrice": "100", "maxPrice": "100", "minQuantity": "0", "maxQuantity": "2",
        }
        for order_id in ("STOP", "TAKE_PROFIT")
    )
    print(f"{'PASS' if ok else 'FAIL'} Open OCO tie")
    passed = passed and ok

    ok = (
        price_units("12345678901234567890.01200", 1000) == 12345678901234567890012
        and decimal_string(-120, 1000) == "-0.12"
        and decimal_string(0, 1000) == "0"
    )
    try:
        price_units("1.001", 100)
    except ValueError:
        pass
    else:
        ok = False
    print(f"{'PASS' if ok else 'FAIL'} Exact decimal units")
    return 0 if passed and ok else 1


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--self-test", action="store_true")
    mode.add_argument("--request", type=Path)
    mode.add_argument("--batch", type=Path)
    args = parser.parse_args()

    if args.self_test:
        return self_test()
    try:
        if args.request is not None:
            result = analyze(load_json(args.request))
        else:
            result = [
                {"id": item["id"], "result": analyze(item["request"])}
                for item in load_json(args.batch)
            ]
    except (OSError, ValueError, TypeError, KeyError) as error:
        parser.error(str(error))
    print(json.dumps(result))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
