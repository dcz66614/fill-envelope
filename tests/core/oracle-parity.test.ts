import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { analyzeEnvelope, type FillRange, type TerminalSignature } from "../../src/core";

const rootUrl = new URL("../../", import.meta.url);
const root = fileURLToPath(rootUrl);
const fixture = "fixtures/generated/scenarios-100.json";
const checksum = "fixtures/generated/scenarios-100.sha256";
const timeout = 120_000;
const bytes = readFileSync(new URL(fixture, rootUrl));
const scenarios: { id: string; request: unknown }[] = JSON.parse(bytes.toString("utf8"));

interface OracleResult {
  terminals: TerminalSignature[];
  envelope: { min: string; max: string };
  fillRanges: Record<string, FillRange>;
}

function sortedSignatures(signatures: TerminalSignature[]): string[] {
  return signatures.map(signature => JSON.stringify(
    Object.fromEntries(Object.entries(signature).sort(([a], [b]) => a.localeCompare(b))),
  )).sort();
}

describe("independent tick-grid oracle parity", () => {
  let results: Map<string, OracleResult>;

  beforeAll(() => {
    const stdout = execFileSync(
      "python3", ["scripts/run_oracle.py", "--fixtures", fixture],
      { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout },
    );
    const batch: { id: string; result: OracleResult }[] = JSON.parse(stdout);
    expect(batch.map(({ id }) => id)).toEqual(scenarios.map(({ id }) => id));
    results = new Map(batch.map(({ id, result }) => [id, result]));
  }, timeout);

  it("matches the pinned SHA-256 and contains S001 through S100", () => {
    const recorded = readFileSync(new URL(checksum, rootUrl), "utf8");
    const digest = createHash("sha256").update(bytes).digest("hex");
    expect(recorded).toBe(`${digest}  scenarios-100.json\n`);
    expect(scenarios.map(({ id }) => id)).toEqual(
      Array.from({ length: 100 }, (_, i) => `S${String(i + 1).padStart(3, "0")}`),
    );
  });

  it("keeps S001 identical to FE-C with envelope [-3, 2]", () => {
    const preset = new URL("fixtures/presets/FE-C.json", rootUrl);
    expect(scenarios[0]).toEqual({ id: "S001", request: JSON.parse(readFileSync(preset, "utf8")) });
    expect(results.get("S001")?.envelope).toEqual({ min: "-3", max: "2" });
  });

  it("uses only standard-library imports and makes no reference to the TypeScript core path", () => {
    const source = readFileSync(new URL("oracle/tick_grid_oracle.py", rootUrl), "utf8");
    expect(source).not.toContain("src/core");
    const check = `
import ast
import sys
from pathlib import Path

tree = ast.parse(Path(sys.argv[1]).read_text(encoding="utf-8"))
for node in ast.walk(tree):
    if isinstance(node, ast.Import):
        names = [alias.name for alias in node.names]
    elif isinstance(node, ast.ImportFrom):
        assert node.level == 0, f"Relative import at line {node.lineno}"
        names = [node.module]
    else:
        continue
    for name in names:
        assert name.split(".")[0] in sys.stdlib_module_names, f"Non-stdlib import: {name}"
`;
    execFileSync("python3", ["-I", "-S", "-c", check, "oracle/tick_grid_oracle.py"], {
      cwd: root, stdio: ["ignore", "pipe", "pipe"], timeout,
    });
  }, timeout);

  it.each(scenarios)("$id agrees on all terminals and fill ranges", ({ id, request }) => {
    const ts = analyzeEnvelope(request);
    expect(ts.analysisStatus, ts.validationErrors?.join(" ")).toBe("COMPLETE");
    const oracle = results.get(id)!;
    expect(sortedSignatures(ts.terminals!)).toEqual(sortedSignatures(oracle.terminals));
    expect(ts.envelope).toEqual({
      terminalGrossPnlMin: oracle.envelope.min,
      terminalGrossPnlMax: oracle.envelope.max,
    });
    expect(ts.fillRanges).toEqual(oracle.fillRanges);
  }, timeout);
});
