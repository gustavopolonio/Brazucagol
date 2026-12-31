import * as THREE from "three";

const STRIPE_COUNT = 12;
// Only the direction that changes color needs many pixels.
const STRIPE_CANVAS_LENGTH = 3072;
const STRIPE_CANVAS_THICKNESS = 16;
const TEXTURE_ANISOTROPY = 16;
// Same proportion as the number panels of the model (NUMBER_ASPECT in avatar-source/build_avatar.py).
const NUMBER_CANVAS_WIDTH = 1200;
const NUMBER_CANVAS_HEIGHT = 1000;
const NUMBER_FONT_FAMILY = "Impact, 'Arial Black', 'Helvetica Neue', Arial, sans-serif";

// The shirt in the resting pose, in meters (shirt_uv in avatar-source/build_avatar.py): V goes from the top to the hem.
const SHIRT_TOP_HEIGHT = 1.44;
const SHIRT_HEM_HEIGHT = 0.862;
// U of the middle of the chest. The sleeves have this same U, so they get a V of their own (separateSleeves).
const SHIRT_FRONT_U = 0.5 / STRIPE_COUNT;
const SMALLEST_SLEEVE_DISTANCE = 0.05;
const CHEST_CANVAS_SIZE = 2048;
// Under the crest and the number of the chest, in meters.
const CHEST_BANDS_TOP = 1.272;
const CHEST_BAND_HEIGHT = 0.05;
const CHEST_BAND_GAP = 0.018;
// Part of the turn around the body.
const SIDE_LINE_WIDTH = 0.012;

/** Moves the sleeves one whole texture down: repeated patterns stay the same and the chest bands can leave the sleeves out. */
export function separateSleeves(geometry: THREE.BufferGeometry) {
  // Every avatar shares the geometry.
  if (geometry.userData.hasSeparateSleeves) return;
  geometry.userData.hasSeparateSleeves = true;
  const { position, uv } = geometry.attributes;
  for (let vertexIndex = 0; vertexIndex < uv.count; vertexIndex += 1) {
    const isSleeve = Math.abs(uv.getX(vertexIndex) - SHIRT_FRONT_U) < 0.0005 && Math.abs(position.getX(vertexIndex)) > SMALLEST_SLEEVE_DISTANCE;
    if (isSleeve) uv.setY(vertexIndex, uv.getY(vertexIndex) + 1);
  }
  uv.needsUpdate = true;
}

/** Bands across the front of the shirt, from side to side. The back stays plain for the big number. */
export function createChestBandsTexture(baseColor: string, bandColors: string[], sideColor?: string) {
  const canvas = document.createElement("canvas");
  canvas.width = CHEST_CANVAS_SIZE;
  canvas.height = CHEST_CANVAS_SIZE;
  const context = canvas.getContext("2d");
  if (!context) return null;
  // The upper half is the body of the shirt and the lower half the sleeves.
  const bodyHeight = CHEST_CANVAS_SIZE / 2;
  const pixelsPerMeter = bodyHeight / (SHIRT_TOP_HEIGHT - SHIRT_HEM_HEIGHT);
  const getCanvasY = (height: number) => (SHIRT_TOP_HEIGHT - height) * pixelsPerMeter;
  context.fillStyle = baseColor;
  context.fillRect(0, 0, CHEST_CANVAS_SIZE, CHEST_CANVAS_SIZE);
  // The front is half a turn around its middle. It starts before U = 0, so it is drawn again one turn later.
  for (const turn of [0, 1]) {
    const frontStart = (SHIRT_FRONT_U - 0.25 + turn) * CHEST_CANVAS_SIZE;
    const frontWidth = CHEST_CANVAS_SIZE / 2;
    bandColors.forEach((bandColor, bandIndex) => {
      context.fillStyle = bandColor;
      const bandTop = CHEST_BANDS_TOP - bandIndex * (CHEST_BAND_HEIGHT + CHEST_BAND_GAP);
      context.fillRect(frontStart, getCanvasY(bandTop), frontWidth, CHEST_BAND_HEIGHT * pixelsPerMeter);
    });
    if (!sideColor) continue;
    context.fillStyle = sideColor;
    const lineTop = getCanvasY(CHEST_BANDS_TOP);
    const lineWidth = SIDE_LINE_WIDTH * CHEST_CANVAS_SIZE;
    for (const sideX of [frontStart, frontStart + frontWidth]) context.fillRect(sideX - lineWidth / 2, lineTop, lineWidth, bodyHeight - lineTop);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.flipY = false; // glTF texture coordinates start at the top
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(1, 0.5);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = TEXTURE_ANISOTROPY;
  return texture;
}

/** Alternating bands around the body ("stripes") or along its height ("hoops"). Null when the cloth has one color. */
export function createStripeTexture(pattern: "solid" | "stripes" | "hoops", baseColor: string, stripeColor: string) {
  if (pattern === "solid") return null;
  const canvas = document.createElement("canvas");
  const isVertical = pattern === "stripes";
  canvas.width = isVertical ? STRIPE_CANVAS_LENGTH : STRIPE_CANVAS_THICKNESS;
  canvas.height = isVertical ? STRIPE_CANVAS_THICKNESS : STRIPE_CANVAS_LENGTH;
  const context = canvas.getContext("2d");
  if (!context) return null;
  const bandSize = STRIPE_CANVAS_LENGTH / STRIPE_COUNT;
  for (let stripeIndex = 0; stripeIndex < STRIPE_COUNT; stripeIndex += 1) {
    context.fillStyle = stripeIndex % 2 === 0 ? baseColor : stripeColor;
    if (isVertical) context.fillRect(stripeIndex * bandSize, 0, bandSize, STRIPE_CANVAS_THICKNESS);
    else context.fillRect(0, stripeIndex * bandSize, STRIPE_CANVAS_THICKNESS, bandSize);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = TEXTURE_ANISOTROPY;
  return texture;
}

/** The player's number in white on a transparent background; the material color paints it. */
export function createShirtNumberTexture(shirtNumber: number) {
  const canvas = document.createElement("canvas");
  canvas.width = NUMBER_CANVAS_WIDTH;
  canvas.height = NUMBER_CANVAS_HEIGHT;
  const context = canvas.getContext("2d");
  if (!context) return null;
  const digits = String(shirtNumber);
  // White everywhere with zero alpha, so the smoothed edges do not turn dark.
  context.fillStyle = "rgba(255, 255, 255, 0.004)";
  context.fillRect(0, 0, NUMBER_CANVAS_WIDTH, NUMBER_CANVAS_HEIGHT);
  context.font = `900 1000px ${NUMBER_FONT_FAMILY}`;
  context.textBaseline = "alphabetic";
  context.textAlign = "left";
  context.fillStyle = "#ffffff";
  // Whatever font the device has, the digits fill the same box.
  const metrics = context.measureText(digits);
  const digitsWidth = metrics.actualBoundingBoxLeft + metrics.actualBoundingBoxRight;
  const digitsHeight = metrics.actualBoundingBoxAscent + metrics.actualBoundingBoxDescent;
  const slant = 0.1;
  const verticalScale = (NUMBER_CANVAS_HEIGHT * 0.86) / digitsHeight;
  const horizontalScale = Math.min(verticalScale * 1.12, (NUMBER_CANVAS_WIDTH * 0.94 - slant * NUMBER_CANVAS_HEIGHT * 0.86) / digitsWidth);
  context.translate(NUMBER_CANVAS_WIDTH / 2, NUMBER_CANVAS_HEIGHT / 2);
  context.transform(1, 0, -slant, 1, 0, 0);
  context.scale(horizontalScale, verticalScale);
  context.fillText(digits, metrics.actualBoundingBoxLeft - digitsWidth / 2, metrics.actualBoundingBoxAscent - digitsHeight / 2);
  const texture = new THREE.CanvasTexture(canvas);
  texture.flipY = false; // glTF texture coordinates start at the top
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = TEXTURE_ANISOTROPY;
  return texture;
}
