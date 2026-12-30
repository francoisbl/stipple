import { afterEach, describe, expect, it, vi } from "vitest";
import { startVectorImport } from "../../demo/io/import-client.js";
import { IMPORT_LIMITS, inspectImportData } from "../../demo/io/import-limits.js";

afterEach(() => vi.useRealTimers());

function setup(options = {}) {
  const worker = { postMessage: vi.fn(), terminate: vi.fn() };
  const createWorker = vi.fn(() => worker);
  const onProgress = vi.fn();
  const files = [new File(["{}"], "test.geojson")];
  const job = startVectorImport(files, { createWorker, onProgress, maxFeatures: 64, ...options });
  return { job, worker, createWorker, onProgress, files };
}

describe("vector worker lifecycle", () => {
  it("passes File handles and releases the worker after a result", async () => {
    const app = setup();
    expect(app.worker.postMessage).toHaveBeenCalledWith({ type: "open", files: app.files, maxFeatures: 64 });
    app.worker.onmessage({ data: { type: "progress", message: "Reading…" } });
    expect(app.onProgress).toHaveBeenCalledWith("Reading…");
    app.worker.onmessage({ data: { type: "result", result: { features: [] } } });
    await expect(app.job.promise).resolves.toEqual({ features: [] });
    expect(app.worker.terminate).toHaveBeenCalledTimes(1);
  });

  it("terminates synchronous conversion on cancel and ignores late messages", async () => {
    const app = setup();
    const result = expect(app.job.promise).rejects.toMatchObject({ name: "AbortError" });
    app.job.cancel();
    app.worker.onmessage({ data: { type: "result", result: { features: ["late"] } } });
    app.worker.onmessage({ data: { type: "progress", message: "late" } });
    app.job.cancel();
    await result;
    expect(app.worker.terminate).toHaveBeenCalledTimes(1);
    expect(app.onProgress).not.toHaveBeenCalled();
  });

  it("times out stalled readers and recovers from crashes or clone failures", async () => {
    vi.useFakeTimers();
    const stalled = setup({ timeoutMs: 20 });
    const rejection = expect(stalled.job.promise).rejects.toThrow(/three-minute/);
    vi.advanceTimersByTime(20);
    await rejection;
    expect(stalled.worker.terminate).toHaveBeenCalledTimes(1);
    const crashed = setup();
    const failure = expect(crashed.job.promise).rejects.toThrow(/worker stopped/);
    crashed.worker.onerror({ preventDefault: vi.fn() });
    await failure;
    expect(crashed.worker.terminate).toHaveBeenCalledTimes(1);
    const invalid = setup();
    const cloneFailure = expect(invalid.job.promise).rejects.toThrow(/could not be received/);
    invalid.worker.onmessageerror();
    await cloneFailure;
  });

  it("rejects oversized or ambiguous selections before allocating a worker", () => {
    const createWorker = vi.fn();
    expect(() => startVectorImport([{ name: "huge.gpkg", size: IMPORT_LIMITS.fileBytes + 1 }], { createWorker })).toThrow(/200 MB/);
    expect(() => startVectorImport([{ name: "a.shp", size: 1 }, { name: "A.shp", size: 1 }], { createWorker })).toThrow(/distinct names/);
    expect(() => startVectorImport(Array.from({ length: 65 }, (_, i) => ({ name: `${i}.shp`, size: 1 })), { createWorker })).toThrow(/at most 64/);
    expect(createWorker).not.toHaveBeenCalled();
  });

  it("bounds geometry depth and coordinate count before recursive validation", () => {
    expect(() => inspectImportData({ coordinates: [[1, 2], [3, 4]] }, 1)).toThrow(/coordinate-position limit/);
    let nested = {};
    for (let index = 0; index < 70; index++) nested = { child: nested };
    expect(() => inspectImportData(nested)).toThrow(/too complex/);
    expect(inspectImportData({ properties: { values: [1, 2, 3] } }, 1)).toBe(0);
  });
});
