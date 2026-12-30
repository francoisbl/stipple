function validateTile(tile) {
  if (!Number.isInteger(tile.width) || !Number.isInteger(tile.height) || tile.width < 1 || tile.height < 1 ||
      !(tile.data instanceof Uint8Array) || tile.data.length !== tile.width * tile.height * 4) {
    throw new TypeError("Sprite tiles must contain positive integer dimensions and matching RGBA bytes");
  }
}

const powerOfTwo = (value) => 2 ** Math.ceil(Math.log2(Math.max(1, value)));

/** Copy periodic gutters from opposite edges, excluding them from the index. */
export function copySpriteTile(atlas, tile, x, y, padding = 1) {
  validateTile(tile);
  if (x < padding || y < padding || x + tile.width + padding > atlas.width || y + tile.height + padding > atlas.height) {
    throw new RangeError("Sprite tile and its padding must fit inside the atlas");
  }
  const gutters = [...Array.from({ length: padding }, (_, i) => i - padding),
    ...Array.from({ length: padding }, (_, i) => tile.width + i)];
  for (let row = -padding; row < tile.height + padding; row++) {
    const sourceY = (row % tile.height + tile.height) % tile.height;
    const rowStart = sourceY * tile.width * 4;
    atlas.data.set(tile.data.subarray(rowStart, rowStart + tile.width * 4), ((y + row) * atlas.width + x) * 4);
    for (const column of gutters) {
      const sourceX = (column % tile.width + tile.width) % tile.width;
      const from = (sourceY * tile.width + sourceX) * 4;
      const to = ((y + row) * atlas.width + x + column) * 4;
      for (let channel = 0; channel < 4; channel++) atlas.data[to + channel] = tile.data[from + channel];
    }
  }
}

/** Deterministic bounded shelf packing. Input tiles are physical pixels. */
export function packSpriteAtlas(entries, { maxSize = 2048, padding = 1, pixelRatio = 1 } = {}) {
  if (!Number.isInteger(maxSize) || maxSize < 4 || maxSize > 4096 || (maxSize & (maxSize - 1)) !== 0 ||
      !Number.isInteger(padding) || padding < 1 || padding > 4 || ![1, 2].includes(pixelRatio)) {
    throw new RangeError("Invalid sprite atlas size, padding or pixel ratio");
  }
  const seen = new Set();
  if (entries.length > 1024) throw new RangeError("A sprite can contain at most 1,024 patterns");
  for (const { id, tile } of entries) {
    if (typeof id !== "string" || !id.trim() || seen.has(id)) throw new TypeError("Sprite image identifiers must be non-empty and unique");
    seen.add(id);
    validateTile(tile);
    if (tile.width + 2 * padding > maxSize || tile.height + 2 * padding > maxSize) {
      throw new RangeError("A pattern is too large for this sprite. Reduce its size or use the individual PNG export");
    }
  }
  if (!entries.length) return { image: { width: 1, height: 1, data: new Uint8Array(4) }, index: Object.create(null) };
  const ordered = [...entries].sort((a, b) => b.tile.height - a.tile.height || b.tile.width - a.tile.width || (a.id < b.id ? -1 : 1));
  const area = ordered.reduce((sum, { tile }) => sum + (tile.width + 2 * padding) * (tile.height + 2 * padding), 0);
  if (area > maxSize * maxSize) throw new RangeError("The sprite exceeds its atlas budget. Reduce the number or size of patterns, or use individual PNG export");
  let best;
  const minimumWidth = powerOfTwo(Math.max(...ordered.map(({ tile }) => tile.width + 2 * padding)));
  for (let width = minimumWidth; width <= maxSize; width *= 2) {
    const positions = new Map();
    let x = 0, y = 0, rowHeight = 0;
    for (const entry of ordered) {
      const w = entry.tile.width + 2 * padding, h = entry.tile.height + 2 * padding;
      if (x + w > width) { x = 0; y += rowHeight; rowHeight = 0; }
      positions.set(entry.id, { x: x + padding, y: y + padding });
      x += w;
      rowHeight = Math.max(rowHeight, h);
    }
    const height = powerOfTwo(y + rowHeight);
    if (height <= maxSize && (!best || width * height < best.width * best.height)) best = { width, height, positions };
  }
  if (!best) throw new RangeError("These patterns cannot fit in one sprite. Use fewer patterns or the individual PNG export");
  const image = { width: best.width, height: best.height, data: new Uint8Array(best.width * best.height * 4) };
  const index = Object.create(null);
  for (const { id, tile, sdf = false } of ordered) {
    const position = best.positions.get(id);
    copySpriteTile(image, tile, position.x, position.y, padding);
    index[id] = { ...position, width: tile.width, height: tile.height, pixelRatio, sdf };
  }
  return { image, index };
}

/** Rare fractional logical sizes are normalized to an exact 1×/2× pair. */
export function resizePeriodicTile(tile, width, height) {
  validateTile(tile);
  if (tile.width === width && tile.height === height) return tile;
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || width * height > 4096 * 4096) {
    throw new RangeError("Invalid sprite resize dimensions");
  }
  const data = new Uint8Array(width * height * 4);
  const wrap = (value, period) => (value % period + period) % period;
  for (let y = 0; y < height; y++) {
    const sy = (y + 0.5) * tile.height / height - 0.5, y0 = Math.floor(sy), fy = sy - y0;
    for (let x = 0; x < width; x++) {
      const sx = (x + 0.5) * tile.width / width - 0.5, x0 = Math.floor(sx), fx = sx - x0;
      let alpha = 0;
      const rgb = [0, 0, 0];
      for (let dy = 0; dy <= 1; dy++) for (let dx = 0; dx <= 1; dx++) {
        const weight = (dx ? fx : 1 - fx) * (dy ? fy : 1 - fy);
        const from = (wrap(y0 + dy, tile.height) * tile.width + wrap(x0 + dx, tile.width)) * 4;
        const a = tile.data[from + 3] * weight;
        alpha += a;
        for (let channel = 0; channel < 3; channel++) rgb[channel] += tile.data[from + channel] * a;
      }
      const to = (y * width + x) * 4;
      data[to + 3] = Math.round(alpha);
      for (let channel = 0; channel < 3; channel++) data[to + channel] = alpha ? Math.round(rgb[channel] / alpha) : 0;
    }
  }
  return { width, height, data };
}
