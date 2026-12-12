import { mkdir, readFile, writeFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import feA from "../../fixtures/presets/FE-A.json" with { type: "json" };
import feB from "../../fixtures/presets/FE-B.json" with { type: "json" };
import feC from "../../fixtures/presets/FE-C.json" with { type: "json" };
import feD from "../../fixtures/presets/FE-D.json" with { type: "json" };
import feE from "../../fixtures/presets/FE-E.json" with { type: "json" };
import feF from "../../fixtures/presets/FE-F.json" with { type: "json" };

const screenshots = "evidence/screenshots";
const feCWorst = ["100", "102", "95", "105", "100"];

function envelope(page: Page) {
  return page.getByLabel("Gross P&L range");
}

function witnessSteps(page: Page) {
  return page.getByRole("list", { name: "Witness price sequence" }).getByRole("listitem");
}

async function computePreset(page: Page, preset: string, expectedRange: string) {
  await page.goto("/");
  await computeLoadedPreset(page, preset, expectedRange);
}

async function computeLoadedPreset(page: Page, preset: string, expectedRange: string) {
  await page.getByLabel("Preset").selectOption(preset);
  await page.getByRole("button", { name: "Compute envelope" }).click();
  await expect(envelope(page)).toHaveText(expectedRange);
  await expect(page.getByText("UNKNOWN_FROM_OHLC", { exact: true })).toBeVisible();
}

const appIssues = new WeakMap<Page, string[]>();

test.beforeEach(async ({ page, baseURL }) => {
  const issues: string[] = [];
  appIssues.set(page, issues);
  page.on("pageerror", (error) => issues.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") issues.push(message.text());
  });
  await page.route(/^https?:\/\//, async (route) => {
    const url = new URL(route.request().url());
    if (url.origin === baseURL) await route.continue();
    else {
      issues.push(`Unexpected remote request to ${url.origin}`);
      await route.abort();
    }
  });
});

test.afterEach(({ page }) => {
  expect(appIssues.get(page), "Browser errors and remote requests").toEqual([]);
});

test("FE-C shows the non-monotonic worst witness and the reachable graph", async ({ page }) => {
  await computePreset(page, "FE-C", "-3 / 2");
  await expect(witnessSteps(page)).toHaveText(feCWorst);
  await page.screenshot({ path: `${screenshots}/fe-c-result.png`, fullPage: true });

  const graph = page.getByRole("region", { name: "Event graph" });
  await expect(graph.getByText("event steps", { exact: true })).toBeVisible();
  await graph.locator(".graph-node.terminal").first().click();
  await expect(graph.locator(".graph-summary")).toContainText(/State \d+ at .* · Terminal/);
  await graph.screenshot({ path: `${screenshots}/fe-c-event-graph.png` });

  await page.getByRole("tab", { name: "Best" }).click();
  await expect(witnessSteps(page)).toHaveText(["100", "105", "95", "100"]);
  await page.getByRole("region", { name: "Path witness" }).screenshot({ path: `${screenshots}/fe-c-best-witness.png` });
});

for (const [preset, range] of [
  ["FE-A", "-3 / 3"], ["FE-B", "-3 / 3"], ["FE-D", "-3 / 2"], ["FE-E", "-4 / -4"], ["FE-F", "0 / 0"],
]) {
  test(`${preset} computes the expected envelope`, async ({ page }) => {
    await computePreset(page, preset, range);
    await expect(witnessSteps(page).first()).toBeVisible();
    await page.screenshot({ path: `${screenshots}/${preset.toLowerCase()}-result.png`, fullPage: true });
  });
}

test("marks a result stale after editing and recomputes with the browser offline", async ({ page, context }) => {
  await computePreset(page, "FE-C", "-3 / 2");
  await page.getByLabel("Quantity").fill("2");
  await expect(page.getByRole("status").filter({ hasText: "STALE" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Export JSON" })).toBeDisabled();

  await context.setOffline(true);
  await page.getByRole("button", { name: "Compute envelope" }).click();
  await expect(envelope(page)).toHaveText("-6 / 4");
  await expect(page.getByText("STALE", { exact: true })).toHaveCount(0);
  expect(page.workers()).toHaveLength(1);
});

test("computes FE-C in a new worker after going offline", async ({ page, context }) => {
  await page.goto("/");
  await expect(page.getByLabel("Preset")).toBeVisible();
  expect(page.workers()).toHaveLength(0);

  await context.setOffline(true);
  expect(await page.evaluate(() => navigator.onLine)).toBe(false);
  const worker = page.waitForEvent("worker");
  await computeLoadedPreset(page, "FE-C", "-3 / 2");
  expect(page.workers()).toEqual([await worker]);
});

test("uses only the preview origin through the full FE-C compute and JSON round trip", async ({ page, context, baseURL }) => {
  const previewOrigin = new URL(baseURL!).origin;
  const requests: string[] = [];
  context.on("request", (request) => requests.push(request.url()));

  await computePreset(page, "FE-C", "-3 / 2");
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export JSON" }).click();
  const download = await downloadPromise;
  const content = await readFile(await download.path(), "utf8");
  expect(download.suggestedFilename()).toBe("fill-envelope.json");
  expect(JSON.parse(content).result).toMatchObject({
    actualFillTruth: "UNKNOWN_FROM_OHLC",
    envelope: { terminalGrossPnlMin: "-3" },
    worstWitness: { priceSequence: feCWorst },
  });

  await page.getByLabel("Preset").selectOption("FE-A");
  const chooserPromise = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Import JSON" }).click();
  const chooser = await chooserPromise;
  await chooser.setFiles({ name: "fill-envelope.json", mimeType: "application/json", buffer: Buffer.from(content) });
  await expect(page.getByLabel("Bar ID")).toHaveValue("FE-C");
  await expect(page.getByLabel("Trigger price")).toHaveValue("102");
  await page.getByRole("button", { name: "Compute envelope" }).click();
  await expect(envelope(page)).toHaveText("-3 / 2");
  await expect(page.getByText("STALE", { exact: true })).toHaveCount(0);

  const origins = [...new Set(requests.map((url) => new URL(url).origin))].sort();
  const external = requests.filter((url) => new URL(url).origin !== previewOrigin);
  const evidence = new URL("../../evidence/offline/", import.meta.url);
  await mkdir(evidence, { recursive: true });
  await writeFile(new URL("network_log.md", evidence), [
    "# FE-C browser network log",
    "",
    "Generated by the Playwright Chromium test against the production preview.",
    "The browser context recorded requests from initial navigation through FE-C selection,",
    "worker compute, JSON export, JSON re-import, and recompute.",
    "",
    `- Request count — ${requests.length}`,
    `- Origins — ${origins.join(", ")}`,
    `- External request count — ${external.length}`,
    "",
  ].join("\n"));
  expect(requests.length).toBeGreaterThan(0);
  expect(external).toEqual([]);
});

for (const [request, min, max] of [
  [feA, "-3", "3"], [feB, "-3", "3"], [feC, "-3", "2"],
  [feD, "-3", "2"], [feE, "-4", "-4"], [feF, "0", "0"],
] as const) {
  const { bar, scenario } = request;
  test(`downloads ${bar.id} JSON and imports it into the form (preset round trip)`, async ({ page }, testInfo) => {
    const range = `${min} / ${max}`;
    await computePreset(page, bar.id, range);

    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: "Export JSON" }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe("fill-envelope.json");
    const file = testInfo.outputPath("fill-envelope.json");
    await download.saveAs(file);
    expect(JSON.parse(await readFile(file, "utf8"))).toMatchObject({
      request,
      result: {
        actualFillTruth: "UNKNOWN_FROM_OHLC",
        envelope: { terminalGrossPnlMin: min, terminalGrossPnlMax: max },
      },
    });

    await page.getByLabel("Preset").selectOption(bar.id === "FE-A" ? "FE-C" : "FE-A");
    const chooserPromise = page.waitForEvent("filechooser");
    await page.getByRole("button", { name: "Import JSON" }).click();
    await (await chooserPromise).setFiles(file);

    const fields: Record<string, string> = {
      "Bar ID": bar.id,
      Open: bar.open,
      High: bar.high,
      Low: bar.low,
      Close: bar.close,
      "Price scale": String(bar.priceScale),
      Scenario: scenario.kind,
      "Stop price": scenario.bracket.stopPrice,
      "Take-profit price": scenario.bracket.takeProfitPrice,
      ...("position" in scenario ? {
        Side: scenario.position.side,
        Quantity: scenario.position.quantity,
        "Entry price": scenario.position.entryPrice,
      } : {
        Side: scenario.entry.side,
        Quantity: scenario.entry.quantity,
        "Entry type": scenario.entry.type,
        "Trigger price": scenario.entry.triggerPrice,
      }),
    };
    for (const [name, value] of Object.entries(fields)) {
      const role = ["Scenario", "Side", "Entry type"].includes(name) ? "combobox" : "textbox";
      await expect(page.getByRole(role, { name, exact: true })).toHaveValue(value);
    }
    await page.getByRole("button", { name: "Compute envelope" }).click();
    await expect(envelope(page)).toHaveText(range);
    await expect(page.getByText("STALE", { exact: true })).toHaveCount(0);
  });
}

test("FE-C fits a 390 pixel viewport", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await computePreset(page, "FE-C", "-3 / 2");
  await expect(witnessSteps(page)).toHaveText(feCWorst);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await page.screenshot({ path: `${screenshots}/fe-c-narrow.png`, fullPage: true });
});
