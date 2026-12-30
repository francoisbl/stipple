export function tileImageToPng(tile) {
  const canvas = document.createElement("canvas");
  canvas.width = tile.width;
  canvas.height = tile.height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("2D canvas context unavailable");
  const pixels = new Uint8ClampedArray(tile.data.buffer, tile.data.byteOffset, tile.data.byteLength);
  context.putImageData(new ImageData(pixels, tile.width, tile.height), 0, 0);
  return new Promise((resolve, reject) => canvas.toBlob((blob) => {
    if (blob) resolve(blob);
    else reject(new Error("Pattern PNG could not be created"));
  }, "image/png"));
}
