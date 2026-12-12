import { expect, it } from "vitest";
import feA from "../../fixtures/presets/FE-A.json";
import fixture from "../../fixtures/presets/FE-C.json";
import { analyzeEnvelope, type AnalyzeRequest } from "../../src/core";
import { isExportDocument } from "../../src/io/json-schema";
import { parseImport, serializeExport } from "../../src/io/json";

const request = fixture as AnalyzeRequest;
const result = analyzeEnvelope(request);

it("round-trips the request and serializes every result field", () => {
  const json = serializeExport(request, result);
  expect(parseImport(json)).toEqual({ request });
  expect(parseImport(JSON.stringify(request))).toEqual({ request });
  expect(JSON.parse(json)).toEqual({ schema: "fill-envelope-export/v1", request, result });
});

it("uses canonical key order independent of insertion order", () => {
  const first = serializeExport(request, result);
  expect(serializeExport(request, result)).toBe(first);
  const reordered = { ...request, bar: Object.fromEntries(Object.entries(request.bar).reverse()) } as AnalyzeRequest;
  expect(serializeExport(reordered, result)).toBe(first);
  expect(Object.keys(JSON.parse(first).request.bar)).toEqual(Object.keys(request.bar).sort());
});

it("rejects malformed JSON, invalid requests and malformed results", () => {
  expect(() => parseImport("{garbage")).toThrow(/valid JSON/);
  expect(() => parseImport("{}")).toThrow(/schema/);
  expect(() => parseImport(JSON.stringify({ ...request, bar: { ...request.bar, high: "94" } }))).toThrow(/bar must satisfy/);
  expect(() => parseImport(JSON.stringify({
    schema: "fill-envelope-export/v1", request, result: { ...result, worstWitness: { priceSequence: [] } },
  }))).toThrow(/Invalid export result/);
});

it("preserves and requires the frozen actual-fill truth", () => {
  const document = JSON.parse(serializeExport(request, result));
  expect(document.result.actualFillTruth).toBe("UNKNOWN_FROM_OHLC");
  expect(isExportDocument(document)).toBe(true);
  document.result.actualFillTruth = "CONFIRMED";
  expect(isExportDocument(document)).toBe(false);
  expect(() => parseImport(JSON.stringify(document))).toThrow(/UNKNOWN_FROM_OHLC/);
});

it("rejects mixed scenarios in both raw requests and export imports with the core error", () => {
  const mixed = { ...fixture, scenario: { ...fixture.scenario, position: feA.scenario.position } };
  const [error] = analyzeEnvelope(mixed).validationErrors ?? [];
  expect(error).toMatch(/scenario\.position/);
  expect(() => parseImport(JSON.stringify(mixed))).toThrow(error);
  expect(() => parseImport(JSON.stringify({ schema: "fill-envelope-export/v1", request: mixed, result })))
    .toThrow(error);
});

it("rejects a supplied witness event step outside the level path", () => {
  const document = JSON.parse(serializeExport(request, result));
  document.result.worstWitness.events[0].step = document.result.worstWitness.levelPath.length;
  expect(() => parseImport(JSON.stringify(document))).toThrow(/Invalid export result/);
});

it("imports older v1 exports whose witness events have no step", () => {
  const document = JSON.parse(serializeExport(request, result));
  const { worstWitness, bestWitness, canonicalPaths } = document.result;
  for (const witness of [worstWitness, bestWitness, ...Object.values(canonicalPaths)]) {
    for (const event of witness.events) delete event.step;
  }
  expect(parseImport(JSON.stringify(document))).toEqual({ request });
});
