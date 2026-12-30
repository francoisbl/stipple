import { makeTile, addPatternFill, patternFromLegacyDefinition, createPatternStyleFragment, type TileImage, type Pattern } from "stipple-maplibre";
import type { Map } from "maplibre-gl";

const image: TileImage = makeTile("stipple", 24, "#1f4e79", 2, 45);
const pattern: Pattern = patternFromLegacyDefinition({ kind: "geometric", pattern: "stipple", size: 24, color: "#1f4e79", weight: 2, angle: 45 });
export const bytes: Uint8Array = image.data;
export const install = (map: Map) => addPatternFill(map, { sourceId: "polygons", pattern: createPatternStyleFragment(pattern) });
