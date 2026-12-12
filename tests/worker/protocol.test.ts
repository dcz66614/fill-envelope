import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import fixture from "../../fixtures/presets/FE-C.json";
import type { AnalyzeRequest } from "../../src/core";
import { createAnalysisClient, handleWorkerMessage, type WorkerRequest, type WorkerResponse } from "../../src/worker/protocol";

const request = fixture as AnalyzeRequest;

class FakeWorker extends EventTarget {
  sent: WorkerRequest[] = [];

  postMessage(message: WorkerRequest) {
    this.sent.push(message);
  }

  respond(message: WorkerResponse) {
    this.dispatchEvent(new MessageEvent("message", { data: message }));
  }
}

describe("worker protocol", () => {
  it("returns the FE-C envelope", () => {
    expect(handleWorkerMessage({ type: "ANALYZE", requestId: "c", payload: request })).toMatchObject({
      type: "RESULT", requestId: "c",
      payload: { envelope: { terminalGrossPnlMin: "-3", terminalGrossPnlMax: "2" } },
    });
  });

  it("reports a malformed message", () => {
    expect(handleWorkerMessage({ type: "ANALYZE", requestId: "broken" })).toMatchObject({
      type: "ERROR", requestId: "broken", code: "MALFORMED_MESSAGE",
    });
  });

  it("reports an unknown message type", () => {
    expect(handleWorkerMessage({ type: "OTHER", requestId: "other" })).toMatchObject({
      type: "ERROR", requestId: "other", code: "UNKNOWN_MESSAGE_TYPE",
    });
  });

  it("correlates concurrent responses that arrive out of order", async () => {
    const worker = new FakeWorker();
    const client = createAnalysisClient(worker);
    const first = client.analyze(request, "first");
    const second = client.analyze({ ...request, bar: { ...request.bar, high: "96" } }, "second");
    expect(worker.sent.map(({ requestId }) => requestId)).toEqual(["first", "second"]);
    worker.respond(handleWorkerMessage(worker.sent[1]));
    worker.respond(handleWorkerMessage(worker.sent[0]));
    await expect(second).resolves.toMatchObject({ analysisStatus: "INVALID_INPUT" });
    await expect(first).resolves.toMatchObject({ analysisStatus: "COMPLETE" });
  });

  it("rejects a duplicate until the original request settles", async () => {
    const worker = new FakeWorker();
    const client = createAnalysisClient(worker);
    const first = client.analyze(request, "same");
    await expect(client.analyze(request, "same")).rejects.toMatchObject({ code: "DUPLICATE_REQUEST_ID" });
    expect(worker.sent).toHaveLength(1);
    worker.respond(handleWorkerMessage(worker.sent[0]));
    await first;
    const next = client.analyze(request, "same");
    worker.respond(handleWorkerMessage(worker.sent[1]));
    await expect(next).resolves.toMatchObject({ analysisStatus: "COMPLETE" });
  });

  it("maps protocol errors to rejected analyses", async () => {
    const worker = new FakeWorker();
    const analysis = createAnalysisClient(worker).analyze(request, "broken");
    worker.respond({ type: "ERROR", requestId: "broken", code: "ANALYSIS_FAILED", message: "Failed." });
    await expect(analysis).rejects.toMatchObject({ code: "ANALYSIS_FAILED", message: "Failed." });
  });

  it("constructs exactly one worker and keeps the worker offline", () => {
    function readSources(dir: string): string {
      return readdirSync(dir, { withFileTypes: true }).map((entry) => {
        const path = join(dir, entry.name);
        return entry.isDirectory() ? readSources(path) : readFileSync(path, "utf8");
      }).join("\n");
    }
    expect(readSources("src").match(/\bnew\s+(?:Worker|FillWorker)\s*\(/g)).toHaveLength(1);
    expect(readSources("src/worker")).toContain("./fill.worker?worker&inline");
    expect(readSources("src/worker")).not.toMatch(/\b(fetch|XMLHttpRequest|WebSocket|localStorage|indexedDB)\b/);
  });
});
