import { describe, expect, it, vi } from "vitest";
import { readVectorFiles } from "../../demo/io/vector-readers.js";
import { importGeoJsonPolygons } from "../../src/engine/geojsonImport";

const feature = { type: "Feature", properties: { name: "Test" }, geometry: {
  type: "Polygon", coordinates: [[[4, 50], [5, 50], [5, 51], [4, 51], [4, 50]]],
} };
const options = { importGeoJsonPolygons, maxFeatures: 64 };
const jsonFile = (value) => new File([JSON.stringify(value)], "test.geojson");

describe("off-thread vector readers", () => {
  it("returns only editable polygons, preserving omitted and ignored counts", async () => {
    const result = await readVectorFiles([jsonFile({ type: "FeatureCollection", features: [
      ...Array.from({ length: 65 }, () => feature),
      { type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [4, 50] } },
    ] })], options);
    expect(result.features).toHaveLength(64);
    expect(result.message).toMatch(/1 non-polygon feature ignored, 1 additional polygon part not loaded/);
    expect(result.features[0]).toEqual(feature);
  });

  it("rejects malformed, projected and over-complex data", async () => {
    await expect(readVectorFiles([new File(["invalid"], "test.json")], options)).rejects.toThrow(/not valid JSON/);
    const projected = structuredClone(feature);
    projected.geometry.coordinates[0][0] = [1000, 1000];
    await expect(readVectorFiles([jsonFile(projected)], options)).rejects.toThrow(/WGS84/);
    await expect(readVectorFiles([jsonFile({ type: "FeatureCollection", features: Array.from({ length: 10_001 }, () => feature) })], options)).rejects.toThrow(/10000 polygon parts/);
    const big = structuredClone(feature);
    big.properties.payload = "x".repeat(8 * 1024 * 1024);
    await expect(readVectorFiles([jsonFile(big)], options)).rejects.toThrow(/8 MB/);
  });

  it("reads Shapefile companions as binary geometry and textual projection metadata", async () => {
    const shp = vi.fn(async () => feature);
    const result = await readVectorFiles([
      new File(["shape"], "test.shp"), new File(["dbf"], "test.dbf"),
      new File(["projection"], "test.prj"), new File(["UTF-8"], "test.cpg"),
    ], { ...options, importModule: async () => ({ default: shp }) });
    expect(shp).toHaveBeenCalledWith({ shp: expect.any(ArrayBuffer), dbf: expect.any(ArrayBuffer), prj: "projection", cpg: "UTF-8" });
    expect(result.features).toHaveLength(1);
  });

  it("opens File arrays with GDAL, converts layers to WGS84 and closes datasets on failure", async () => {
    const dataset = { pointer: 1 };
    const gdal = {
      open: vi.fn(async () => ({ datasets: [dataset] })),
      getInfo: vi.fn(async () => ({ type: "vector", layers: [{ name: "polygons" }] })),
      ogr2ogr: vi.fn(async () => "converted.geojson"),
      getFileBytes: vi.fn(async () => new TextEncoder().encode(JSON.stringify(feature))),
      close: vi.fn(async () => {}),
    };
    const files = [new File(["package"], "test.gpkg")];
    const result = await readVectorFiles(files, { ...options, loadGdal: async () => gdal });
    expect(gdal.open).toHaveBeenCalledWith(files, [], []);
    expect(gdal.ogr2ogr).toHaveBeenCalledWith(dataset, ["-f", "GeoJSON", "-t_srs", "EPSG:4326", "-skipfailures", "polygons"], "vector_1.geojson");
    expect(result.features).toHaveLength(1);
    gdal.ogr2ogr.mockRejectedValue(new Error("conversion failed"));
    await expect(readVectorFiles(files, { ...options, loadGdal: async () => gdal })).rejects.toThrow(/conversion failed/);
    expect(gdal.close).toHaveBeenCalledTimes(2);
    gdal.ogr2ogr.mockResolvedValue("converted.geojson");
    const zipFiles = [new File(["archive"], "dataset.zip")];
    const fallback = await readVectorFiles(zipFiles, { ...options, loadGdal: async () => gdal,
      importModule: async () => { throw new Error("Not a Shapefile ZIP"); },
    });
    expect(gdal.open).toHaveBeenLastCalledWith(zipFiles, [], ["vsizip"]);
    expect(fallback.features).toHaveLength(1);
  });

  it("rejects excessive GeoParquet rows before decompression", async () => {
    const read = vi.fn();
    await expect(readVectorFiles([new File(["PAR1"], "test.parquet")], {
      ...options, importModule: async (url) => url.includes("compressors") ? { compressors: {} }
        : { parquetMetadataAsync: async () => ({ num_rows: 100_001 }), parquetReadObjects: read },
    })).rejects.toThrow(/100,000 row limit/);
    expect(read).not.toHaveBeenCalled();
  });

  it("decodes GeoParquet properties and rejects unsupported CRS", async () => {
    let code = 4326;
    const importModule = async (url) => url.includes("compressors") ? { compressors: {} } : {
      parquetMetadataAsync: async () => ({ num_rows: 1, key_value_metadata: [{ key: "geo", value: JSON.stringify({
        primary_column: "geom", columns: { geom: { crs: { id: { authority: "EPSG", code } } } },
      }) }] }),
      parquetReadObjects: async () => [{ geom: feature.geometry, population: 42n, raw: new Uint8Array([1]) }],
    };
    const files = [new File(["PAR1"], "test.parquet")];
    const result = await readVectorFiles(files, { ...options, importModule });
    expect(result.features[0].properties).toEqual({ population: "42" });
    code = 3857;
    await expect(readVectorFiles(files, { ...options, importModule })).rejects.toThrow(/projected CRS/);
  });
});
