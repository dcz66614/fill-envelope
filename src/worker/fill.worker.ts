import { handleWorkerMessage } from "./protocol";

self.onmessage = (event: MessageEvent<unknown>) => {
  self.postMessage(handleWorkerMessage(event.data));
};
