// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import fixture from "../../fixtures/presets/FE-C.json";
import { analyzeEnvelope } from "../../src/core";
import { EnvelopePanel } from "../../src/ui/EnvelopePanel";

afterEach(cleanup);
const result = analyzeEnvelope(fixture);

it("shows FE-C gross P&L, ambiguity, fill ranges and actual-fill truth", () => {
  render(<EnvelopePanel result={result} />);
  const range = screen.getByLabelText("Gross P&L range");
  expect(within(range).getByText("-3")).toBeTruthy();
  expect(within(range).getByText("2")).toBeTruthy();
  expect(screen.getByText("AMBIGUOUS")).toBeTruthy();
  expect(screen.getByRole("table")).toBeTruthy();
  expect(screen.getByText("UNKNOWN_FROM_OHLC")).toBeTruthy();
});

it("shows the search limit without exposing envelope or fill-range numbers", () => {
  render(<EnvelopePanel result={{ ...result, analysisStatus: "UNKNOWN_LIMIT", modelOutcome: "UNKNOWN" }} />);
  expect(screen.getByRole("status").textContent).toMatch(/search limit reached — no envelope/i);
  expect(screen.queryByLabelText("Gross P&L range")).toBeNull();
  expect(screen.queryByRole("table")).toBeNull();
  expect(screen.queryByText("-3")).toBeNull();
});
