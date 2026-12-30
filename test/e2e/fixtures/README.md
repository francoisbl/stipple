# Vector import fixtures

All `two-polygons.*` fixtures represent the two original rectangles defined in
`two-polygons.geojson` (West and East, WGS84).

- GeoPackage and Shapefile companions were converted from that GeoJSON with
  `ogr2ogr -f GPKG ... -nln polygons` and `ogr2ogr -f "ESRI Shapefile" ...`.
- GeoParquet was written with hyparquet-writer 0.18.12: a `name` STRING column,
  a `geometry` BYTE_ARRAY column containing little-endian Polygon WKB, default
  Snappy compression, and `geo` metadata declaring version 1.0.0, primary column
  `geometry`, WKB encoding and Polygon geometry type. Omitted CRS means CRS84.
- The KML fixture is generated inline by the external-reader browser test.

These tiny fixtures contain no third-party data. The optional external-reader
tests use the production pinned readers; the CPU-bound decoder test replaces
only the decoder module to make cancellation timing deterministic.
