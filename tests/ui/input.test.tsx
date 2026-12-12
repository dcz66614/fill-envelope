// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { App } from "../../src/ui/App";

vi.mock("../../src/worker/client", async () => {
  const { analyzeEnvelope } = await import("../../src/core");
  return { getAnalysisClient: () => ({ analyze: async (request: unknown) => analyzeEnvelope(request) }) };
});

afterEach(cleanup);

function loadFec() {
  render(<App />);
  fireEvent.change(screen.getByLabelText("Preset"), { target: { value: "FE-C" } });
}

it("loads the FE-C bar and pending STOP order", () => {
  loadFec();
  for (const [label, value] of Object.entries({
    "Bar ID": "FE-C", Open: "100", High: "105", Low: "95", Close: "100",
    "Price scale": "1", Scenario: "PENDING_ENTRY", Side: "BUY", Quantity: "1",
    "Entry type": "STOP", "Trigger price": "102", "Stop price": "99", "Take-profit price": "104",
  })) {
    expect((screen.getByLabelText(label) as HTMLInputElement).value).toBe(value);
  }
  fireEvent.change(screen.getByLabelText("Entry type"), { target: { value: "MARKET" } });
  expect(screen.queryByLabelText("Trigger price")).toBeNull();
});

it("marks the displayed result stale after editing an input", async () => {
  loadFec();
  fireEvent.click(screen.getByRole("button", { name: "Compute envelope" }));
  const range = await screen.findByLabelText("Gross P&L range");
  expect(range.textContent).toBe("-3 / 2");
  fireEvent.change(screen.getByLabelText("High"), { target: { value: "106" } });
  expect(screen.getByRole("status").textContent).toBe("STALE");
  expect(range.closest(".stale-result")).not.toBeNull();
});

it("shows core validation errors for high below low", async () => {
  loadFec();
  fireEvent.change(screen.getByLabelText("High"), { target: { value: "94" } });
  fireEvent.click(screen.getByRole("button", { name: "Compute envelope" }));
  expect((await screen.findByRole("alert")).textContent).toContain("bar must satisfy");
});
