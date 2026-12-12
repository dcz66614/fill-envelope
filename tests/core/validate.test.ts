import { describe, expect, it } from "vitest";
import feA from "../../fixtures/presets/FE-A.json";
import feC from "../../fixtures/presets/FE-C.json";
import { analyzeEnvelope } from "../../src/core";
import { formatPrice, formatPrice2, parsePrice, parsePrice2 } from "../../src/core/price";
import { FROZEN_ASSUMPTIONS, validateRequest } from "../../src/core/validate";

function request() {
  return {
    schema: "fill-envelope/v1",
    bar: { id: "FE-C", open: "100", high: "105", low: "95", close: "100", priceScale: 1 },
    scenario: {
      kind: "PENDING_ENTRY",
      entry: { id: "ENTRY-1", type: "STOP", side: "BUY", quantity: "1", triggerPrice: "102" },
      bracket: { stopPrice: "99", takeProfitPrice: "104" },
    },
    assumptions: { ...FROZEN_ASSUMPTIONS },
  };
}

function expectInvalid(input: unknown, message: string) {
  const result = validateRequest(input);
  expect(result.ok).toBe(false);
  expect(result.parsed).toBeNull();
  expect(result.errors.some(error => error.includes(message))).toBe(true);
}

describe("validateRequest", () => {
  it("parses FE-C into exact BigInt price and quantity units", () => {
    expect(validateRequest(request())).toEqual({
      ok: true,
      errors: [],
      parsed: {
        bar: { id: "FE-C", open: 100n, high: 105n, low: 95n, close: 100n, priceScale: 1 },
        scenario: {
          kind: "PENDING_ENTRY",
          entry: { id: "ENTRY-1", type: "STOP", side: "BUY", quantity: 1n, triggerPrice: 102n },
          bracket: { stopPrice: 99n, takeProfitPrice: 104n },
        },
      },
    });
  });

  it.each([{ low: "101" }, { high: "99" }, { close: "106" }, { close: "94" }])(
    "rejects an OHLC invariant violation from %o",
    change => {
      const input = request();
      expectInvalid({ ...input, bar: { ...input.bar, ...change } }, "bar must satisfy");
    },
  );

  it.each(["-1", "0", "1e2", "100.", " 100", "100\n", 100])("rejects price %j", open => {
    const input = request();
    expectInvalid({ ...input, bar: { ...input.bar, open } }, "bar.open");
  });

  it.each([3, 0, -10, 10 ** 16, "100"])("rejects priceScale %j", priceScale => {
    const input = request();
    expectInvalid({ ...input, bar: { ...input.bar, priceScale } }, "bar.priceScale");
  });

  it.each([10, 100])("rejects 100.005 at scale %d without rounding", priceScale => {
    const input = request();
    expectInvalid({ ...input, bar: { ...input.bar, open: "100.005", priceScale } }, "bar.open");
  });

  it("accepts exact decimal prices with the requested precision", () => {
    const input = request();
    const thousandths = validateRequest({ ...input, bar: { ...input.bar, open: "100.005", priceScale: 1000 } });
    const hundredths = validateRequest({ ...input, bar: { ...input.bar, open: "100.05", priceScale: 100 } });
    expect(thousandths.parsed?.bar.open).toBe(100005n);
    expect(hundredths.parsed?.bar.open).toBe(10005n);
  });

  it.each(["0", "-1", "1.5", "1\n", 1])("rejects quantity %j", quantity => {
    const input = request();
    const { scenario } = input;
    expectInvalid({ ...input, scenario: { ...scenario, entry: { ...scenario.entry, quantity } } }, "quantity");
  });

  it("rejects a MARKET entry with a trigger, even if its value is undefined", () => {
    const input = request();
    const { scenario } = input;
    for (const triggerPrice of ["102", undefined]) {
      expectInvalid({
        ...input, scenario: { ...scenario, entry: { ...scenario.entry, type: "MARKET", triggerPrice } },
      }, "MARKET entry");
    }
  });

  it.each(["STOP", "LIMIT"])("rejects %s without a trigger", type => {
    const input = request();
    const { scenario } = input;
    const entry = { id: "E", side: "BUY", type, quantity: "1" };
    expectInvalid({ ...input, scenario: { ...scenario, entry } }, "triggerPrice");
  });

  it.each(["STOP", "TAKE_PROFIT"])("rejects duplicate order id %s", id => {
    const input = request();
    const { scenario } = input;
    expectInvalid({ ...input, scenario: { ...scenario, entry: { ...scenario.entry, id } } }, "duplicates");
  });

  it.each([
    ["scenario.position", feC, { ...feC.scenario, position: feA.scenario.position }],
    ["scenario.entry", feA, { ...feA.scenario, entry: feC.scenario.entry }],
    ["scenario.extra", feC, { ...feC.scenario, extra: true }],
    ["scenario.position.extra", feA, { ...feA.scenario, position: { ...feA.scenario.position, extra: true } }],
    ["scenario.entry.extra", feC, { ...feC.scenario, entry: { ...feC.scenario.entry, extra: true } }],
    ["scenario.bracket.extra", feC, { ...feC.scenario, bracket: { ...feC.scenario.bracket, extra: true } }],
  ])("rejects the incompatible or unknown field %s", (field, fixture, scenario) => {
    const result = analyzeEnvelope({ ...fixture, scenario });
    expect(result.analysisStatus).toBe("INVALID_INPUT");
    expect(result.validationErrors).toContainEqual(expect.stringContaining(field));
  });

  it("accepts an empty bracket", () => {
    const input = request();
    const result = validateRequest({ ...input, scenario: { ...input.scenario, bracket: {} } });
    expect(result.ok).toBe(true);
    expect(result.parsed?.scenario.bracket).toEqual({});
  });

  it("rejects mismatched or extra assumptions", () => {
    const input = request();
    expectInvalid({ ...input, assumptions: { ...input.assumptions, fees: "NONZERO" } }, "assumptions");
    expectInvalid({ ...input, assumptions: { ...input.assumptions, extra: true } }, "assumptions");
  });

  it("rejects a schema mismatch, empty bar id and unknown direction", () => {
    const input = request();
    expectInvalid({ ...input, schema: "fill-envelope/v2" }, "schema");
    expectInvalid({ ...input, bar: { ...input.bar, id: "" } }, "bar.id");
    expectInvalid({
      ...input, scenario: { ...input.scenario, entry: { ...input.scenario.entry, side: "LONG" } },
    }, "scenario.entry.side");
  });

  it("validates prices on both bracket legs and active positions", () => {
    const input = request();
    expectInvalid({
      ...input,
      scenario: {
        kind: "ACTIVE_POSITION",
        position: { id: "P", side: "SHORT", quantity: "1", entryPrice: "-1" },
        bracket: { stopPrice: "0", takeProfitPrice: "NaN" },
      },
    }, "position.entryPrice");
    const errors = validateRequest({
      ...input, scenario: { ...input.scenario, bracket: { stopPrice: "0", takeProfitPrice: "NaN" } },
    }).errors;
    expect(errors).toEqual([
      expect.stringContaining("bracket.stopPrice"), expect.stringContaining("bracket.takeProfitPrice"),
    ]);
  });
});

describe("fixed-point price conversion", () => {
  it("parses an exact half-unit price at the highest supported scale", () => {
    const scale = 10 ** 15;
    const midpoint = "100.0000000000000005";
    expect(parsePrice2(midpoint, scale)).toBe(200000000000000001n);
    expect(formatPrice2(200000000000000001n, scale)).toBe(midpoint);
  });

  it("preserves prices past the safe integer range and trims trailing zeros", () => {
    const units = parsePrice("90071992547409937.120000", 1_000_000);
    expect(units).toBe(90071992547409937120000n);
    expect(formatPrice(units!, 1_000_000)).toBe("90071992547409937.12");
    expect(formatPrice(-10n, 100)).toBe("-0.1");
    expect(formatPrice(0n, 100)).toBe("0");
  });
});
