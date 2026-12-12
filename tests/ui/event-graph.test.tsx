// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import fixture from "../../fixtures/presets/FE-C.json";
import { analyzeEnvelope } from "../../src/core";
import { EventGraph } from "../../src/ui/EventGraph";
import { WitnessPanel } from "../../src/ui/WitnessPanel";

afterEach(cleanup);
const result = analyzeEnvelope(fixture);

it("shows the FE-C worst witness in event step order and switches paths", () => {
  render(<WitnessPanel result={result} priceScale={fixture.bar.priceScale} />);
  const sequence = screen.getByRole("list", { name: "Witness price sequence" });
  expect(within(sequence).getAllByRole("listitem").map((chip) => chip.textContent)).toEqual(["100", "102", "95", "105", "100"]);
  expect(screen.getByText("event step")).toBeTruthy();
  expect(screen.queryByText(/time/i)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: /STOP_FILLED/ }));
  expect(screen.getByRole("button", { name: /STOP_FILLED/ }).getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(screen.getByRole("tab", { name: "Best" }));
  expect(within(sequence).getAllByRole("listitem").map((chip) => chip.textContent)).toEqual(["100", "105", "95", "100"]);
});

it("renders every graph node and exposes the selected state's order statuses", () => {
  render(<EventGraph result={result} priceScale={fixture.bar.priceScale} />);
  const nodes = screen.getAllByTestId("graph-node");
  expect(nodes).toHaveLength(result.eventGraph!.nodes.length);
  expect(screen.getByText("event steps")).toBeTruthy();
  expect(screen.queryByText(/time/i)).toBeNull();
  fireEvent.click(nodes[1]);
  expect(nodes[1].getAttribute("aria-pressed")).toBe("true");
  expect(screen.getByText(/State 1 at .*Entry/, { selector: "p" })).toBeTruthy();
});

it("shows visited and terminal counts when the graph is omitted", () => {
  render(<EventGraph result={{ ...result, eventGraph: undefined, eventGraphOmitted: true }} priceScale={fixture.bar.priceScale} />);
  expect(screen.getByText(new RegExp(`${result.searchStats.visitedStates} visited states · ${result.searchStats.terminalStates} terminal states`))).toBeTruthy();
});

it("plots half-unit prices at the request scale in both charts", () => {
  const priceScale = 1_000_000;
  const precise = analyzeEnvelope({
    ...fixture,
    bar: { ...fixture.bar, priceScale },
    scenario: { ...fixture.scenario, bracket: { stopPrice: "102", takeProfitPrice: "102.000001" } },
  });
  const { container } = render(<><EventGraph result={precise} priceScale={priceScale} />
    <WitnessPanel result={precise} priceScale={priceScale} /></>);
  const midpoint = "102.0000005";
  for (const name of ["Reachable event graph", "Witness price path"]) {
    const chart = screen.getByRole("group", { name });
    expect(within(chart).getByText(midpoint).getAttribute("y")).toMatch(/^\d/);
  }
  expect(container.querySelector(".witness-line")?.getAttribute("points")).not.toMatch(/NaN|Infinity/);
});

it("places the stop marker on the later 102 step after a same-price entry", () => {
  const priceScale = 10;
  const repeatedPrice = analyzeEnvelope({
    ...fixture,
    bar: { ...fixture.bar, priceScale },
    scenario: { ...fixture.scenario, bracket: { stopPrice: "102" } },
  });
  const { container } = render(<WitnessPanel result={repeatedPrice} priceScale={priceScale} />);
  fireEvent.click(screen.getByRole("tab", { name: "P1" }));
  fireEvent.click(screen.getByRole("button", { name: /STOP_FILLED/ }));

  const path = repeatedPrice.canonicalPaths.openHighLowClose.levelPath;
  const points = container.querySelectorAll(".witness-point");
  const entry = container.querySelector(".fill-marker:not(.selected)");
  const stop = container.querySelector(".fill-marker.selected");
  const entryStep = path.indexOf("102");
  const stopStep = path.indexOf("102", entryStep + 1);
  expect(entryStep).toBe(1);
  expect(stopStep).toBe(3);
  expect(entry?.getAttribute("cx")).toBe(points[entryStep].getAttribute("cx"));
  expect(stop?.getAttribute("cx")).toBe(points[stopStep].getAttribute("cx"));
});
