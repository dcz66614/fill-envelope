import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { arch, cpus, platform, release } from "node:os";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = new URL("../", import.meta.url);
const fixturePath = "fixtures/generated/scenarios-100.json";
const fixture = await readFile(new URL(fixturePath, root));
const checksum = await readFile(new URL("fixtures/generated/scenarios-100.sha256", root), "utf8");
const fixtureSha256 = createHash("sha256").update(fixture).digest("hex");
const scenarios = JSON.parse(fixture);
if (!checksum.startsWith(`${fixtureSha256}  `) || scenarios.length !== 100) {
  throw new Error("Expected the pinned batch of 100 scenarios.");
}

const presets = await Promise.all(Array.from("ABCDEF", async (letter) => {
  const id = `FE-${letter}`;
  const request = JSON.parse(await readFile(new URL(`fixtures/presets/${id}.json`, root), "utf8"));
  return { id, request };
}));

const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL("src/core/index.ts", root))],
  bundle: true,
  platform: "node",
  format: "esm",
  write: false,
});
const { analyzeEnvelope } = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString("base64")}`);

function measure(inputs) {
  const timings = [];
  const batchStart = performance.now();
  for (const { id, request } of inputs) {
    const start = performance.now();
    const result = analyzeEnvelope(request);
    const ms = performance.now() - start;
    if (result.analysisStatus !== "COMPLETE") {
      throw new Error(`${id}: unexpected analysis status ${result.analysisStatus}`);
    }
    timings.push({ id, ms });
  }
  const totalMs = performance.now() - batchStart;
  const sortedMs = timings.map(({ ms }) => ms).sort((a, b) => a - b);
  return { timings, p95Ms: sortedMs[Math.ceil(0.95 * sortedMs.length) - 1], maxMs: sortedMs.at(-1), totalMs };
}

const environment = { node: process.version, platform: platform(), arch: arch(), release: release(), cpu: cpus()[0]?.model };
const method = "Bundle the public core entry with esbuild. In a fresh Node process, time one sequential analyzeEnvelope call per input with performance.now(), with no explicit warm-up. Batch wall time includes loop overhead and excludes bundling, fixture loading and reporting. p95 uses nearest rank.";
const pinned = measure(scenarios);
const fePresets = measure(presets);
const gates = {
  pinnedP95: { limitMs: 100, pass: pinned.p95Ms <= 100 },
  presetP95: { limitMs: 100, pass: fePresets.p95Ms <= 100 },
  pinnedTotal: { limitMs: 5000, pass: pinned.totalMs <= 5000 },
};
const report = { environment, method, fixturePath, fixtureSha256, pinned, presets: fePresets, gates };

const status = (gate) => gate.pass ? "PASS" : "FAIL";
const row = (name, run) => `| ${name} | ${run.timings.length} | ${run.p95Ms.toFixed(3)} | ${run.maxMs.toFixed(3)} | ${run.totalMs.toFixed(3)} |`;
const summary = `# T015 core performance

Node ${environment.node} on ${environment.platform} ${environment.arch} (${environment.release}), ${environment.cpu}.

${method}

| Inputs | Count | p95 (ms) | Max (ms) | Total (ms) |
| --- | ---: | ---: | ---: | ---: |
${row("Pinned scenarios", pinned)}
${row("FE-A through FE-F", fePresets)}

- Pinned core p95 ≤ 100 ms — **${status(gates.pinnedP95)}**
- Preset core p95 ≤ 100 ms — **${status(gates.presetP95)}**
- Pinned batch ≤ 5 s — **${status(gates.pinnedTotal)}**

Run \`node scripts/perf.mjs\` to regenerate this report and the per-scenario timings in [perf_report.json](perf_report.json). Run \`npm run build\` before \`npm run verify:release\`. The release verifier checks the existing build.

These timings cover the Node environment above.
`;

const evidence = new URL("evidence/performance/", root);
await mkdir(evidence, { recursive: true });
await writeFile(new URL("perf_report.json", evidence), JSON.stringify(report, null, 2) + "\n");
await writeFile(new URL("PERF.md", evidence), summary);
for (const [name, { timings }] of [["Pinned scenarios", pinned], ["Presets", fePresets]]) {
  console.log(name);
  for (const { id, ms } of timings) console.log(`${id}  ${ms.toFixed(3)} ms`);
}
console.log(summary);
if (Object.values(gates).some((gate) => !gate.pass)) process.exitCode = 1;
