import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import feC from "../../fixtures/presets/FE-C.json";
import { analyzeEnvelope } from "../../src/core";

const boundaries = [
  ["BUY", "102", "104", "2"],
  ["BUY", "102", "103", "1"],
  ["SELL", "98", "96", "2"],
  ["SELL", "98", "97", "1"],
] as const;

const cases = [
  ...boundaries.map(([side, triggerPrice, takeProfitPrice, max]) => ({
    id: `${side}-${max}-1`,
    envelope: { min: "0", max },
    request: {
      ...feC,
      scenario: {
        ...feC.scenario,
        entry: { ...feC.scenario.entry, side, triggerPrice },
        bracket: { stopPrice: triggerPrice, takeProfitPrice },
      },
    },
  })),
  { id: "FE-C", request: feC, envelope: { min: "-3", max: "2" } },
];

const directory = mkdtempSync(join(tmpdir(), "fill-envelope-r1-"));
const batch = join(directory, "requests.json");

type Result = ReturnType<typeof analyzeEnvelope>;
let oracle: Map<string, {
  envelope: { min: string; max: string };
  terminals: NonNullable<Result["terminals"]>;
  fillRanges: Result["fillRanges"];
}>;
try {
  writeFileSync(batch, JSON.stringify(cases));
  const root = fileURLToPath(new URL("../../", import.meta.url));
  const output = execFileSync("python3", ["-I", "oracle/tick_grid_oracle.py", "--batch", batch], { cwd: root, encoding: "utf8" });
  oracle = new Map(JSON.parse(output).map(({ id, result }: { id: string; result: unknown }) => [id, result]));
} finally {
  rmSync(directory, { recursive: true, force: true });
}

it.each(cases)("$id agrees with the Oracle at the expected envelope", ({ id, request, envelope }) => {
  const expected = oracle.get(id)!;
  expect(expected.envelope).toEqual(envelope);
  const result = analyzeEnvelope(request);
  expect(result.analysisStatus).toBe("COMPLETE");
  expect(result.envelope).toEqual({
    terminalGrossPnlMin: envelope.min, terminalGrossPnlMax: envelope.max,
  });
  expect(result.terminals).toHaveLength(expected.terminals.length);
  expect(result.terminals).toEqual(expect.arrayContaining(expected.terminals));
  expect(result.fillRanges).toEqual(expected.fillRanges);
});
