import type { WebviewToExtensionMessage } from "../../src/shared/protocol";

interface VsCodeApi {
  postMessage(message: WebviewToExtensionMessage): void;
}

declare function acquireVsCodeApi(): VsCodeApi;

const api: VsCodeApi =
  typeof acquireVsCodeApi === "function"
    ? acquireVsCodeApi()
    : {
        postMessage: (msg) => {
          console.log("[Mock VSCode API]", msg);
        },
      };

export function postToExtension(message: WebviewToExtensionMessage): void {
  api.postMessage(message);
}
