# T015 core performance

Node v24.22.1 on linux x64 (7.0.0-56-generic), AMD EPYC 9D25 126-Core Processor.

Bundle the public core entry with esbuild. In a fresh Node process, time one sequential analyzeEnvelope call per input with performance.now(), with no explicit warm-up. Batch wall time includes loop overhead and excludes bundling, fixture loading and reporting. p95 uses nearest rank.

| Inputs | Count | p95 (ms) | Max (ms) | Total (ms) |
| --- | ---: | ---: | ---: | ---: |
| Pinned scenarios | 100 | 1.487 | 5.249 | 47.892 |
| FE-A through FE-F | 6 | 1.228 | 1.228 | 3.712 |

- Pinned core p95 ≤ 100 ms — **PASS**
- Preset core p95 ≤ 100 ms — **PASS**
- Pinned batch ≤ 5 s — **PASS**

Run `node scripts/perf.mjs` to regenerate this report and the per-scenario timings in [perf_report.json](perf_report.json). Run `npm run build` before `npm run verify:release`. The release verifier checks the existing build.

These timings cover the Node environment above.
