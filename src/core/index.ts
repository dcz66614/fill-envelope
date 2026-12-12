import { analyzeEnvelopeInternal } from "./envelope";
import type { AnalysisResult } from "./types";

export type * from "./types";

export function analyzeEnvelope(request: unknown): AnalysisResult {
  return analyzeEnvelopeInternal(request);
}
