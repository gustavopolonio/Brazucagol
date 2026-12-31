import * as THREE from "three";

import type { KitStripe, ShirtPattern } from "@/lib/club-kit";

// Only the direction that changes color needs many pixels.
const STRIPES_CANVAS_LENGTH = 1024;
const STRIPES_CANVAS_THICKNESS = 16;
// The fading hoops change color in both directions, but around the body it is slow.
const FADING_HOOPS_CANVAS_WIDTH = 256;
// How far a hoop goes before nothing is left of it, as a part of the turn around the body. Half a turn is the whole front.
const HOOP_FADE_LENGTH = 0.3;
export const TEXTURE_ANISOTROPY = 16;
// Same proportion as the number panels of the model (NUMBER_ASPECT in avatar-source/build_avatar.py).
const NUMBER_CANVAS_WIDTH = 1200;
const NUMBER_CANVAS_HEIGHT = 1000;
const NUMBER_FONT_FAMILY = "Impact, 'Arial Black', 'Helvetica Neue', Arial, sans-serif";

// U of the middle of the front, in the shirt and in the shorts (STRIPE_PERIODS in avatar-source/build_avatar.py).
export const FRONT_U = 0.5 / 12;
const SMALLEST_SLEEVE_DISTANCE = 0.05;

type FadingHoopsPattern = Extract<ShirtPattern, { type: "fadingHoops" }>;

// Diagonal patterns, in the resting position in meters: where the canvas starts or has its middle, the direction in which its
// stripes follow each other (x: to the left of the player, y: up), and how much of the shirt the canvas covers.
const SASH = { middle: new THREE.Vector2(-0.012, 1.145), direction: new THREE.Vector2(0.55, -0.24).normalize(), length: 0.36 };
const DIAGONAL_STRIPES = { top: new THREE.Vector2(0, 1.44), direction: new THREE.Vector2(0.52, -0.85).normalize(), length: 0.58 };
// Of the lines around the number, in the pixels of its canvas
const NUMBER_OUTLINE_WIDTH = 42;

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

/**
 * The colors of one of the two fading hoops around the body: from the right arm of the player (0), over the chest to the left one
 * (0.5) and over the back to the right one again (1).
 */
export function getFadingHoopStops({ color, hoopColor }: FadingHoopsPattern, isFirstHoop: boolean): [place: number, color: string][] {
  if (isFirstHoop) return [[0.5 - HOOP_FADE_LENGTH, color], [0.5, hoopColor], [0.5 + HOOP_FADE_LENGTH, color]];
  return [[0, hoopColor], [HOOP_FADE_LENGTH, color], [1 - HOOP_FADE_LENGTH, color], [1, hoopColor]];
}

function paintFadingHoops(context: CanvasRenderingContext2D, pattern: FadingHoopsPattern) {
  const { width, height } = context.canvas;
  for (const isFirstHoop of [true, false]) {
    const gradient = context.createLinearGradient(0, 0, width, 0);
    for (const [place, color] of getFadingHoopStops(pattern, isFirstHoop)) gradient.addColorStop(place, color);
    context.fillStyle = gradient;
    context.fillRect(0, isFirstHoop ? 0 : height / 2, width, height / 2);
  }
}

/** The cloth of the shirt or of the shorts. Null when it has one color. */
export function createPatternTexture(pattern: ShirtPattern) {
  if (pattern.type === "solid") return null;
  const isVertical = pattern.type === "verticalStripes";
  const thickness = pattern.type === "fadingHoops" ? FADING_HOOPS_CANVAS_WIDTH : STRIPES_CANVAS_THICKNESS;
  const canvas = document.createElement("canvas");
  canvas.width = isVertical ? STRIPES_CANVAS_LENGTH : thickness;
  canvas.height = isVertical ? STRIPES_CANVAS_THICKNESS : STRIPES_CANVAS_LENGTH;
  const context = canvas.getContext("2d");
  if (!context) return null;
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  if (pattern.type === "chestBands" || pattern.type === "sash") {
    context.fillStyle = pattern.color;
    context.fillRect(0, 0, canvas.width, canvas.height);
    if (pattern.type === "chestBands") {
      paintStripes(context, pattern.bands, isVertical, pattern.top, pattern.height);
    } else {
      paintStripes(context, pattern.bands, isVertical, 0.5 - pattern.width / 2, pattern.width);
      // There is only one sash.
      texture.wrapT = THREE.ClampToEdgeWrapping;
    }
  } else if (pattern.type === "fadingHoops") {
    paintFadingHoops(context, pattern);
    texture.repeat.y = pattern.repeats;
    // The canvas starts under the right arm.
    texture.offset.x = 0.25 - FRONT_U;
  } else {
    // The canvas has one group of stripes and the texture repeats it.
    paintStripes(context, pattern.stripes, isVertical);
    if (isVertical) {
      texture.repeat.x = pattern.repeats;
      texture.offset.x = getStripesOffset(pattern.stripes, pattern.repeats);
    } else if (pattern.type === "hoops") {
      texture.repeat.y = pattern.repeats;
    }
  }
  texture.flipY = false; // glTF texture coordinates start at the top
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = TEXTURE_ANISOTROPY;
  return texture;
}

/**
 * How to find the place of a point of the shirt in the canvas of a diagonal pattern: x * its x + y * its y + z. A straight line
 * across the body is not straight in the texture coordinates. Null for the other patterns, which use those.
 */
export function getDiagonalCoordinate(pattern: ShirtPattern): THREE.Vector3 | null {
  if (pattern.type !== "sash" && pattern.type !== "diagonalStripes") return null;
  const isSash = pattern.type === "sash";
  const { direction, length } = isSash ? SASH : DIAGONAL_STRIPES;
  const scale = (isSash ? 1 : pattern.repeats) / length;
  const start = isSash ? 0.5 - SASH.middle.dot(direction) * scale : -DIAGONAL_STRIPES.top.dot(direction) * scale;
  return new THREE.Vector3(direction.x * scale, direction.y * scale, start);
}

/** Puts the middle of the first stripe in the middle of the front. */
export function getStripesOffset(stripes: KitStripe[], repeats: number): number {
  const totalWidth = stripes.reduce((total, stripe) => total + stripe.width, 0);
  return stripes[0].width / totalWidth / 2 - FRONT_U * repeats;
}

/** The player's number on a transparent background. */
export function createShirtNumberTexture(shirtNumber: number, color: string, outlineColor: string | null = null) {
  const canvas = document.createElement("canvas");
  canvas.width = NUMBER_CANVAS_WIDTH;
  canvas.height = NUMBER_CANVAS_HEIGHT;
  const context = canvas.getContext("2d");
  if (!context) return null;
  const digits = String(shirtNumber);
  // The color of the edge everywhere, almost without opacity, so the smoothed edges do not turn dark.
  context.globalAlpha = 0.004;
  context.fillStyle = outlineColor ?? color;
  context.fillRect(0, 0, NUMBER_CANVAS_WIDTH, NUMBER_CANVAS_HEIGHT);
  context.globalAlpha = 1;
  context.font = `900 1000px ${NUMBER_FONT_FAMILY}`;
  context.textBaseline = "alphabetic";
  context.textAlign = "left";
  context.fillStyle = color;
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
  const left = metrics.actualBoundingBoxLeft - digitsWidth / 2;
  const baseline = metrics.actualBoundingBoxAscent - digitsHeight / 2;
  if (outlineColor) {
    // Half of the line is under the digits.
    context.lineWidth = (2 * NUMBER_OUTLINE_WIDTH) / verticalScale;
    context.lineJoin = "round";
    context.strokeStyle = outlineColor;
    context.strokeText(digits, left, baseline);
  }
  context.fillText(digits, left, baseline);
  const texture = new THREE.CanvasTexture(canvas);
  texture.flipY = false; // glTF texture coordinates start at the top
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = TEXTURE_ANISOTROPY;
  return texture;
}
