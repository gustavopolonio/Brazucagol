import assert from "node:assert/strict";
import { test } from "node:test";

import type { ShirtPattern } from "../../lib/club-kit.ts";
import { FRONT_U, getDiagonalCoordinate, getStripesOffset } from "./avatar3dTextures.ts";

const STRIPES = [
  { color: "#ffffff", width: 3 },
  { color: "#000000", width: 1 },
];
const SASH: ShirtPattern = { type: "sash", color: "#ffffff", bands: STRIPES, width: 0.3 };
const DIAGONAL_STRIPES: ShirtPattern = { type: "diagonalStripes", stripes: STRIPES, repeats: 4, fadeColor: null };

/** `x`: to the left of the player, `y`: height, in meters. */
function getPlace(pattern: ShirtPattern, x: number, y: number): number {
  const { x: xScale, y: yScale, z: start } = getDiagonalCoordinate(pattern)!;
  return x * xScale + y * yScale + start;
}

test("the first vertical stripe is in the middle of the front", () => {
  for (const repeats of [4, 9]) {
    // The middle of the first stripe, which takes 3 of the 4 parts of the group.
    assert.ok(Math.abs(FRONT_U * repeats + getStripesOffset(STRIPES, repeats) - 0.375) < 1e-9);
  }
});

test("the sash goes from the left shoulder of the player to the right hip", () => {
  const isOnSash = (x: number, y: number) => Math.abs(getPlace(SASH, x, y) - 0.5) < 0.15;

  assert.ok(isOnSash(0.09, 1.38) && isOnSash(-0.12, 0.9));
  assert.ok(!isOnSash(-0.09, 1.38) && !isOnSash(0.12, 0.9));
  // The first band is the one on the left of who looks at the player.
  assert.ok(getPlace(SASH, -0.1, 1.145) < getPlace(SASH, 0.1, 1.145));
});

test("the diagonal stripes go down from the shoulders and rise to the right of who looks at the front", () => {
  assert.ok(getPlace(DIAGONAL_STRIPES, 0, 1.44) < getPlace(DIAGONAL_STRIPES, 0, 1));
  assert.ok(getPlace(DIAGONAL_STRIPES, 0.1, 1.2) > getPlace(DIAGONAL_STRIPES, -0.1, 1.2));
  assert.ok(Math.abs(getPlace(DIAGONAL_STRIPES, 0, 1.44)) < 1e-9);
});

test("the other patterns use the texture coordinates of the model", () => {
  assert.equal(getDiagonalCoordinate({ type: "solid", color: "#ffffff" }), null);
  assert.equal(getDiagonalCoordinate({ type: "hoops", stripes: STRIPES, repeats: 2 }), null);
});
