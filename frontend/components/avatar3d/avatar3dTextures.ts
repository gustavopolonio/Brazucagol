import * as THREE from "three";

import type { KitStripe, ShirtPattern } from "@/lib/club-kit";

// Only the direction that changes color needs many pixels.
const STRIPES_CANVAS_LENGTH = 1024;
const STRIPES_CANVAS_THICKNESS = 16;
export const TEXTURE_ANISOTROPY = 16;
// Same proportion as the number panels of the model (NUMBER_ASPECT in avatar-source/build_avatar.py).
const NUMBER_CANVAS_WIDTH = 1200;
const NUMBER_CANVAS_HEIGHT = 1000;
const NUMBER_FONT_FAMILY = "Impact, 'Arial Black', 'Helvetica Neue', Arial, sans-serif";

// U of the middle of the front, in the shirt and in the shorts (STRIPE_PERIODS in avatar-source/build_avatar.py).
export const FRONT_U = 0.5 / 12;
const SMALLEST_SLEEVE_DISTANCE = 0.05;

/**
 * The sleeves are painted in the texture coordinates of the middle of the chest. This moves them one whole turn down, where
 * the material knows that they are sleeves (avatar3dMaterials.ts).
 */
export function separateSleeves(geometry: THREE.BufferGeometry) {
  // Every avatar shares the geometry.
  if (geometry.userData.hasSeparateSleeves) return;
  geometry.userData.hasSeparateSleeves = true;
  const { position, uv } = geometry.attributes;
  for (let vertexIndex = 0; vertexIndex < uv.count; vertexIndex += 1) {
    const isSleeve = Math.abs(uv.getX(vertexIndex) - FRONT_U) < 0.0005 && Math.abs(position.getX(vertexIndex)) > SMALLEST_SLEEVE_DISTANCE;
    if (isSleeve) uv.setY(vertexIndex, uv.getY(vertexIndex) + 1);
  }
  uv.needsUpdate = true;
}

/** Stripes one after the other. `start` and `length` are parts of the canvas (0 to 1). */
function paintStripes(context: CanvasRenderingContext2D, stripes: KitStripe[], isVertical: boolean, start = 0, length = 1) {
  const totalWidth = stripes.reduce((total, stripe) => total + stripe.width, 0);
  let stripeStart = start * STRIPES_CANVAS_LENGTH;
  for (const { color, width } of stripes) {
    const stripeLength = (width / totalWidth) * length * STRIPES_CANVAS_LENGTH;
    context.fillStyle = color;
    if (isVertical) context.fillRect(stripeStart, 0, stripeLength, STRIPES_CANVAS_THICKNESS);
    else context.fillRect(0, stripeStart, STRIPES_CANVAS_THICKNESS, stripeLength);
    stripeStart += stripeLength;
  }
}

/** The cloth of the shirt or of the shorts. Null when it has one color. */
export function createPatternTexture(pattern: ShirtPattern) {
  if (pattern.type === "solid") return null;
  const isVertical = pattern.type === "verticalStripes";
  const canvas = document.createElement("canvas");
  canvas.width = isVertical ? STRIPES_CANVAS_LENGTH : STRIPES_CANVAS_THICKNESS;
  canvas.height = isVertical ? STRIPES_CANVAS_THICKNESS : STRIPES_CANVAS_LENGTH;
  const context = canvas.getContext("2d");
  if (!context) return null;
  const texture = new THREE.CanvasTexture(canvas);
  if (pattern.type === "chestBands") {
    context.fillStyle = pattern.color;
    context.fillRect(0, 0, canvas.width, canvas.height);
    paintStripes(context, pattern.bands, isVertical, pattern.top, pattern.height);
  } else {
    // The canvas has one group of stripes and the texture repeats it.
    paintStripes(context, pattern.stripes, isVertical);
    if (isVertical) {
      texture.repeat.x = pattern.repeats;
      texture.offset.x = getStripesOffset(pattern.stripes, pattern.repeats);
    } else {
      texture.repeat.y = pattern.repeats;
    }
  }
  texture.flipY = false; // glTF texture coordinates start at the top
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = TEXTURE_ANISOTROPY;
  return texture;
}

/** Puts the middle of the first stripe in the middle of the front. */
export function getStripesOffset(stripes: KitStripe[], repeats: number): number {
  const totalWidth = stripes.reduce((total, stripe) => total + stripe.width, 0);
  return stripes[0].width / totalWidth / 2 - FRONT_U * repeats;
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
