export const IMPORT_LIMITS = Object.freeze({
  fileBytes: 200 * 1024 * 1024,
  decodedBytes: 256 * 1024 * 1024,
  polygonParts: 10_000,
  positions: 1_000_000,
  displayedPositions: 200_000,
  resultBytes: 8 * 1024 * 1024,
  nodes: 2_000_000,
  depth: 64,
  timeoutMs: 180_000,
});

export function validateImportFiles(files) {
  if (!files.length) throw new TypeError("Select a vector dataset first");
  if (files.length > 64) throw new RangeError("Select at most 64 companion files per import");
  if (files.reduce((sum, file) => sum + file.size, 0) > IMPORT_LIMITS.fileBytes) {
    throw new RangeError("The selected files exceed the 200 MB browser limit");
  }
  // Readers mount companions by basename. Duplicate paths would overwrite data.
  const names = new Set();
  for (const file of files) {
    const name = file.name.toLowerCase();
    if (names.has(name)) throw new TypeError("Selected files must have distinct names");
    names.add(name);
  }
}

/** Bound nested GeoJSON before invoking recursive geometry validation. */
export function inspectImportData(input, maxPositions = IMPORT_LIMITS.positions) {
  const pending = [[input, 0, false]];
  let nodes = 0, positions = 0;
  while (pending.length) {
    const [value, depth, coordinates] = pending.pop();
    if (++nodes > IMPORT_LIMITS.nodes || depth > IMPORT_LIMITS.depth) {
      throw new RangeError("This dataset is too complex to open in the browser");
    }
    if (!value || typeof value !== "object") continue;
    if (Array.isArray(value)) {
      if (coordinates && value.length >= 2 && typeof value[0] === "number" && typeof value[1] === "number") {
        if (++positions > maxPositions) throw new RangeError(`This dataset exceeds the ${maxPositions.toLocaleString("en-US")} coordinate-position limit`);
      }
      if (pending.length + value.length > IMPORT_LIMITS.nodes) throw new RangeError("This dataset is too complex to open in the browser");
      for (let index = 0; index < value.length; index++) pending.push([value[index], depth + 1, coordinates]);
    } else {
      for (const key of Object.keys(value)) pending.push([value[key], depth + 1, key === "coordinates"]);
    }
  }
  return positions;
}
