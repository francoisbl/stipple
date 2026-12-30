// Classic worker: GDAL 2.8 uses importScripts and WORKERFS. Dynamic imports
// keep the lightweight readers and library validation as ordinary ES modules.
self.onmessage = async ({ data }) => {
  if (data.type !== "open") return;
  const report = (message) => self.postMessage({ type: "progress", message });
  try {
    report("Preparing format reader…");
    const [{ readVectorFiles }, { importGeoJsonPolygons }] = await Promise.all([
      import("./vector-readers.js"), import("../../dist/index.js"),
    ]);
    const result = await readVectorFiles(data.files, {
      maxFeatures: data.maxFeatures, importGeoJsonPolygons, report,
      async loadGdal(path) {
        // GDAL installs its own RPC handler when loaded in a classic worker.
        // Keep this worker's one-job protocol and run GDAL directly here.
        const handler = self.onmessage;
        try { importScripts(`${path}/gdal3.js`); }
        finally { self.onmessage = handler; }
        return self.initGdalJs({ path, useWorker: false,
          logHandler() {}, errorHandler() {},
        });
      },
    });
    self.postMessage({ type: "result", result });
  } catch (error) {
    const raw = error?.message || "This dataset could not be opened";
    const message = /dynamically imported module|module script failed|importScripts/i.test(raw)
      ? "The format reader could not be loaded. Check your connection and try again"
      : raw;
    self.postMessage({ type: "error", name: error?.name, message });
  }
};
