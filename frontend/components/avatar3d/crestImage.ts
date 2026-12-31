const OPAQUE = 250;
const NEARLY_WHITE = 238;

/**
 * Some crests come in a white box. This makes the box transparent, from the borders of the picture up to the crest: the white
 * inside of the crest stays. `pixels` has four values (red, green, blue and opacity) for each pixel.
 */
export function removeWhiteBox(pixels: Uint8ClampedArray, width: number, height: number): void {
  const isWhite = (pixelIndex: number) => [0, 1, 2].every((channel) => pixels[pixelIndex * 4 + channel] >= NEARLY_WHITE);
  const isOpaque = (pixelIndex: number) => pixels[pixelIndex * 4 + 3] >= OPAQUE;
  const lastPixel = width * height - 1;
  const corners = [0, width - 1, lastPixel - (width - 1), lastPixel];
  if (!corners.every((pixelIndex) => isOpaque(pixelIndex) && isWhite(pixelIndex))) return;

  const waiting = [...corners];
  while (waiting.length > 0) {
    const pixelIndex = waiting.pop()!;
    if (pixels[pixelIndex * 4 + 3] === 0 || !isWhite(pixelIndex)) continue;
    pixels[pixelIndex * 4 + 3] = 0;
    const column = pixelIndex % width;
    if (column > 0) waiting.push(pixelIndex - 1);
    if (column < width - 1) waiting.push(pixelIndex + 1);
    if (pixelIndex >= width) waiting.push(pixelIndex - width);
    if (pixelIndex + width <= lastPixel) waiting.push(pixelIndex + width);
  }
}
