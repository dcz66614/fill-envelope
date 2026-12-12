/// <reference types="vite/client" />
import FillWorker from "./fill.worker?worker&inline";
import { createAnalysisClient } from "./protocol";

let client: ReturnType<typeof createAnalysisClient> | undefined;

export function getAnalysisClient() {
  // The worker must be available even if the browser goes offline before the first compute.
  return client ??= createAnalysisClient(new FillWorker());
}
