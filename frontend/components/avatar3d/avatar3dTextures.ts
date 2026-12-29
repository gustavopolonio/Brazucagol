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
