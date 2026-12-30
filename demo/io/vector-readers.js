import { IMPORT_LIMITS, inspectImportData, validateImportFiles } from "./import-limits.js";

export async function readVectorFiles(files, { importGeoJsonPolygons, maxFeatures = 64, report = () => {}, loadGdal, importModule = (url) => import(url) }) {
  if (!Number.isInteger(maxFeatures) || maxFeatures < 1 || maxFeatures > 64) throw new RangeError("Editable polygon limit must be between 1 and 64");
  const GDAL_PACKAGE_URL = "https://cdn.jsdelivr.net/npm/gdal3.js@2.8.1/dist/package";
  const SHPJS_URL = "https://cdn.jsdelivr.net/npm/shpjs@6.2.0/dist/shp.esm.js";
  const HYPARQUET_URL = "https://cdn.jsdelivr.net/npm/hyparquet@1.27.1/+esm";
  const HYPARQUET_COMPRESSORS_URL = "https://cdn.jsdelivr.net/npm/hyparquet-compressors@1.1.1/+esm";
  const SHAPEFILE_PARTS = new Set(["shp", "shx", "dbf", "prj", "cpg"]);
  let gdalPromise;

  function extensionOf(file) {
    const match = file.name.toLowerCase().match(/\.([^.]+)$/);
    return match ? match[1] : "";
  }

  function collectGeoJsonFeatures(value, features = []) {
    if (Array.isArray(value)) {
      value.forEach((entry) => collectGeoJsonFeatures(entry, features));
    } else if (value?.type === "FeatureCollection" && Array.isArray(value.features)) {
      for (const feature of value.features) features.push(feature);
    } else if (value?.type === "Feature") {
      features.push(value);
    } else if (typeof value?.type === "string") {
      features.push({ type: "Feature", properties: {}, geometry: value });
    }
    return features;
  }

  function serializableProperty(value) {
    if (typeof value === "bigint") return value.toString();
    if (value instanceof Uint8Array || value instanceof ArrayBuffer) return undefined;
    if (Array.isArray(value)) {
      return value.map(serializableProperty).filter((entry) => entry !== undefined);
    }
    if (value && typeof value === "object") {
      return Object.fromEntries(
        Object.entries(value)
          .map(([key, entry]) => [key, serializableProperty(entry)])
          .filter(([, entry]) => entry !== undefined),
      );
    }
    return value;
  }

  async function readJsonFile(file) {
    try {
      return JSON.parse(await file.text());
    } catch {
      throw new TypeError("This file is not valid JSON");
    }
  }

  async function readShapefile(files) {
    const { default: shp } = await importModule(SHPJS_URL);
    const zip = files.length === 1 && extensionOf(files[0]) === "zip";
    if (zip) return shp(await files[0].arrayBuffer());

    const parts = new Map(files.map((file) => [extensionOf(file), file]));
    if (!parts.has("shp")) {
      throw new TypeError("Select the .shp file with its companion files");
    }
    const input = {};
    for (const extension of ["shp", "dbf"]) {
      if (parts.has(extension)) input[extension] = await parts.get(extension).arrayBuffer();
    }
    for (const extension of ["prj", "cpg"]) {
      if (parts.has(extension)) input[extension] = await parts.get(extension).text();
    }
    return shp(input);
  }

  function geoParquetMetadata(metadata) {
    const entries = metadata?.key_value_metadata || metadata?.keyValueMetadata || [];
    const entry = Array.isArray(entries)
      ? entries.find((item) => item?.key === "geo")
      : entries.geo;
    const raw = entry?.value ?? entry;
    if (!raw) return null;
    try {
      return JSON.parse(typeof raw === "string" ? raw : new TextDecoder().decode(raw));
    } catch {
      return null;
    }
  }

  function assertGeoParquetCrs(geo) {
    const primary = geo?.primary_column;
    const crs = primary ? geo?.columns?.[primary]?.crs : null;
    if (!crs) return;
    const id = crs.id || crs.coordinate_system?.id;
    const authority = String(id?.authority || "").toUpperCase();
    const code = String(id?.code || "").toUpperCase();
    const allowed = (authority === "EPSG" && code === "4326") ||
      (authority === "OGC" && code === "CRS84");
    if (!allowed) {
      throw new RangeError("This GeoParquet uses a projected CRS. Reproject it to EPSG:4326 before opening it");
    }
  }

  async function readGeoParquet(file) {
    const [{ parquetMetadataAsync, parquetReadObjects }, { compressors }] = await Promise.all([
      importModule(HYPARQUET_URL),
      importModule(HYPARQUET_COMPRESSORS_URL),
    ]);
    const buffer = await file.arrayBuffer();
    const metadata = await parquetMetadataAsync(buffer);
    const geo = geoParquetMetadata(metadata);
    assertGeoParquetCrs(geo);
    if (Number(metadata.num_rows) > 100_000) throw new RangeError("GeoParquet exceeds the 100,000 row limit");
    report("Decoding GeoParquet geometry…");
    const rows = await parquetReadObjects({ file: buffer, compressors });
    inspectImportData(rows);
    const primaryColumn = geo?.primary_column;
    const features = [];

    rows.forEach((row) => {
      const geometryEntry = primaryColumn && row[primaryColumn]?.type
        ? [primaryColumn, row[primaryColumn]]
        : Object.entries(row).find(([, value]) => (
          value && typeof value === "object" && typeof value.type === "string" &&
          ("coordinates" in value || value.type === "GeometryCollection")
        ));
      if (!geometryEntry) return;
      const [geometryColumn, geometry] = geometryEntry;
      const properties = Object.fromEntries(
        Object.entries(row)
          .filter(([key]) => key !== geometryColumn)
          .map(([key, value]) => [key, serializableProperty(value)])
          .filter(([, value]) => value !== undefined),
      );
      features.push({ type: "Feature", geometry, properties });
    });
    return {
      type: "FeatureCollection",
      features,
    };
  }

  function getGdal() {
    if (!gdalPromise) { report("Loading GeoPackage / GDAL reader…"); gdalPromise = loadGdal(GDAL_PACKAGE_URL); }
    return gdalPromise;
  }

  async function readWithGdal(files) {
    const Gdal = await getGdal();
    report("Opening vector layers…");
    const isZip = files.length === 1 && extensionOf(files[0]) === "zip";
    const opened = await Gdal.open(files, [], isZip ? ["vsizip"] : []);
    if (!opened.datasets.length) {
      throw new TypeError(opened.errors?.[0] || "This vector dataset could not be opened");
    }
    const documents = [];
    let outputSerial = 0;
    let convertedBytes = 0;
    try {
      for (const dataset of opened.datasets) {
        const info = await Gdal.getInfo(dataset);
        if (info.type !== "vector") continue;
        const layers = info.layers?.length ? info.layers : [null];
        for (const layer of layers) {
          report("Converting layer " + (outputSerial + 1) + " to WGS84…");
          const options = ["-f", "GeoJSON", "-t_srs", "EPSG:4326", "-skipfailures"];
          if (layer?.name) options.push(layer.name);
          const output = await Gdal.ogr2ogr(dataset, options, `vector_${++outputSerial}.geojson`);
          const bytes = await Gdal.getFileBytes(output);
          convertedBytes += bytes.byteLength;
          if (convertedBytes > IMPORT_LIMITS.decodedBytes) throw new RangeError("Converted data exceeds the 256 MB limit");
          documents.push(JSON.parse(new TextDecoder().decode(bytes)));
        }
      }
    } finally {
      await Promise.all(opened.datasets.map((dataset) => Gdal.close(dataset)));
    }
    if (!documents.length) throw new TypeError("No vector layer was found in this dataset");
    return documents;
  }

  async function read(fileList) {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    validateImportFiles(files);
    report("Reading " + files.map((file) => file.name).join(", ") + "…");

    const extensions = new Set(files.map(extensionOf));
    let documents;
    if (files.length === 1 && (extensions.has("geojson") || extensions.has("json"))) {
      documents = [await readJsonFile(files[0])];
    } else if (files.length === 1 && (extensions.has("parquet") || extensions.has("geoparquet"))) {
      documents = [await readGeoParquet(files[0])];
    } else if ([...extensions].some((extension) => SHAPEFILE_PARTS.has(extension))) {
      documents = [await readShapefile(files)];
    } else if (files.length === 1 && extensions.has("zip")) {
      try {
        documents = [await readShapefile(files)];
      } catch {
        documents = await readWithGdal(files);
      }
    } else {
      documents = await readWithGdal(files);
    }

    report("Validating polygon geometry…");
    inspectImportData(documents);
    const geoJson = {
      type: "FeatureCollection",
      features: documents.flatMap((document) => collectGeoJsonFeatures(document)),
    };
    let imported;
    try {
      imported = importGeoJsonPolygons(geoJson, IMPORT_LIMITS.polygonParts);
    } catch (error) {
      const isShapefile = extensions.has("zip") ||
        [...extensions].some((extension) => SHAPEFILE_PARTS.has(extension));
      if (isShapefile && error instanceof RangeError && /WGS84/.test(error.message)) {
        if (!extensions.has("prj") && !extensions.has("zip")) {
          throw new RangeError(
            "This Shapefile uses projected coordinates. Select its .prj file together with the .shp and .dbf files, or open the complete dataset as a ZIP",
          );
        }
        throw new RangeError(
          "The Shapefile CRS could not be converted to WGS84. Check that its .prj file is present and valid",
        );
      }
      throw error;
    }
    const openedFeatures = imported.features.slice(0, maxFeatures);
    const omittedPolygons = imported.features.length - openedFeatures.length;
    const names = files.map((file) => file.name).join(", ");
    inspectImportData(openedFeatures, IMPORT_LIMITS.displayedPositions);
    const ignored = imported.ignoredFeatures
      ? `, ${imported.ignoredFeatures} non-polygon feature${imported.ignoredFeatures === 1 ? "" : "s"} ignored`
      : "";
    const omitted = omittedPolygons
      ? `, ${omittedPolygons} additional polygon part${omittedPolygons === 1 ? "" : "s"} not loaded`
      : "";
    const result = { features: openedFeatures, names, message: `${openedFeatures.length} polygon${openedFeatures.length === 1 ? "" : "s"} opened${ignored}${omitted}` };
    if (new TextEncoder().encode(JSON.stringify(result)).byteLength > IMPORT_LIMITS.resultBytes) {
      throw new RangeError("The editable result exceeds the 8 MB browser limit. Simplify the geometry or attributes first");
    }
    report("Preparing " + openedFeatures.length + " polygons…");
    return result;
  }

  return read(files);
}
