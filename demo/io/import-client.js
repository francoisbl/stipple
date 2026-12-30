import { IMPORT_LIMITS, validateImportFiles } from "./import-limits.js";

/** Files are structured-cloned Blob handles; their bytes are read in the worker. */
export function startVectorImport(files, {
  maxFeatures,
  onProgress = () => {},
  createWorker = () => new Worker(new URL("./vector-worker.js", import.meta.url), { name: "stipple-vector-import" }),
  timeoutMs = IMPORT_LIMITS.timeoutMs,
} = {}) {
  validateImportFiles(files);
  const worker = createWorker();
  let settled = false, rejectPromise, timer;
  const cleanup = () => { clearTimeout(timer); worker.terminate(); };
  const promise = new Promise((resolve, reject) => {
    rejectPromise = reject;
    const fail = (error) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(error);
    };
    worker.onmessage = ({ data }) => {
      if (settled) return;
      if (data.type === "progress") { onProgress(data.message); return; }
      if (data.type === "result") {
        settled = true; cleanup(); resolve(data.result);
      } else if (data.type === "error") {
        const error = new Error(data.message || "This dataset could not be opened");
        error.name = data.name || "Error";
        fail(error);
      }
    };
    worker.onerror = (event) => {
      event.preventDefault?.();
      fail(new Error("The import worker stopped. Try a smaller dataset or reload the page"));
    };
    worker.onmessageerror = () => fail(new Error("The converted dataset could not be received"));
    timer = setTimeout(() => fail(new Error("Import exceeded the three-minute limit. Try a smaller dataset")), timeoutMs);
    try { worker.postMessage({ type: "open", files, maxFeatures }); }
    catch (error) { fail(error); }
  });
  return {
    promise,
    cancel() {
      if (settled) return;
      settled = true; cleanup();
      rejectPromise(new DOMException("Import cancelled", "AbortError"));
    },
  };
}
