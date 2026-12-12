import { analyzeEnvelope, type AnalysisResult, type AnalyzeRequest } from "../core";

export type WorkerRequest = { type: "ANALYZE"; requestId: string; payload: AnalyzeRequest };
export type WorkerResponse =
  | { type: "RESULT"; requestId: string; payload: AnalysisResult }
  | { type: "ERROR"; requestId: string; code: string; message: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isRequestId(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "";
}

export function handleWorkerMessage(data: unknown): WorkerResponse {
  const requestId = isRecord(data) && isRequestId(data.requestId) ? data.requestId : "";
  if (!isRecord(data) || !requestId || typeof data.type !== "string") {
    return { type: "ERROR", requestId, code: "MALFORMED_MESSAGE", message: "Expected a message type and request ID." };
  }
  if (data.type !== "ANALYZE") {
    return { type: "ERROR", requestId, code: "UNKNOWN_MESSAGE_TYPE", message: "Expected an ANALYZE message." };
  }
  if (!isRecord(data.payload)) {
    return { type: "ERROR", requestId, code: "MALFORMED_MESSAGE", message: "Expected an analysis request object." };
  }

  try {
    return { type: "RESULT", requestId, payload: analyzeEnvelope(data.payload) };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Analysis failed.";
    return { type: "ERROR", requestId, code: "ANALYSIS_FAILED", message };
  }
}

interface WorkerLike {
  postMessage(message: WorkerRequest): void;
  addEventListener(type: "message" | "error" | "messageerror", listener: EventListener): void;
}

class AnalysisClientError extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
    this.name = "AnalysisClientError";
  }
}

export function createAnalysisClient(worker: WorkerLike) {
  const pending = new Map<string, {
    resolve: (result: AnalysisResult) => void;
    reject: (error: unknown) => void;
  }>();

  worker.addEventListener("message", (event) => {
    const { data } = event as MessageEvent<WorkerResponse>;
    const request = pending.get(data.requestId);
    if (!request) return;
    pending.delete(data.requestId);
    if (data.type === "RESULT") request.resolve(data.payload);
    else request.reject(new AnalysisClientError(data.code, data.message));
  });

  function rejectPending(error: AnalysisClientError) {
    for (const request of pending.values()) request.reject(error);
    pending.clear();
  }

  let workerFailure: AnalysisClientError | undefined;
  worker.addEventListener("error", (event) => {
    const message = (event as ErrorEvent).message || "Analysis worker failed.";
    workerFailure = new AnalysisClientError("WORKER_FAILED", message);
    rejectPending(workerFailure);
  });
  worker.addEventListener("messageerror", () => {
    rejectPending(new AnalysisClientError("MESSAGE_FAILED", "Could not read the analysis worker response."));
  });

  return {
    analyze(payload: AnalyzeRequest, requestId: string): Promise<AnalysisResult> {
      if (workerFailure) return Promise.reject(workerFailure);
      if (!isRequestId(requestId)) {
        return Promise.reject(new AnalysisClientError("INVALID_REQUEST_ID", "Expected a nonempty request ID."));
      }
      if (pending.has(requestId)) {
        return Promise.reject(new AnalysisClientError("DUPLICATE_REQUEST_ID", `Request ${requestId} is already in flight.`));
      }

      return new Promise((resolve, reject) => {
        pending.set(requestId, { resolve, reject });
        try {
          worker.postMessage({ type: "ANALYZE", requestId, payload });
        } catch (error) {
          pending.delete(requestId);
          const message = error instanceof Error ? error.message : "Could not send analysis request.";
          reject(new AnalysisClientError("POST_MESSAGE_FAILED", message));
        }
      });
    },
  };
}
