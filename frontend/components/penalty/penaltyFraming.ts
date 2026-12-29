import type { Avatar3dFoot } from "../avatar3d/avatar3dConfig.ts";
import { clamp01, mix, smoothStep } from "./motionMath.ts";
import { GOAL_HALF_WIDTH, GOAL_LINE_Z, type FieldPoint } from "./penaltyField.ts";

export type PenaltyFraming = { position: FieldPoint; target: FieldPoint; fieldOfView: number };

/** The cameras of a right-footed kicker, for a tall screen and for a wide one. */
export type FramingPresets = { portrait: PenaltyFraming; landscape: PenaltyFraming };

// Behind a right-footed kicker, to his right and high enough to see the goalkeeper's feet over his head. A tall screen needs to be close, with a wide lens.
export const PENALTY_FRAMING_PRESETS: FramingPresets = {
  portrait: { position: { x: 0.5, y: 3.2, z: 7.3 }, target: { x: 0.04, y: 0.5, z: -2 }, fieldOfView: 50 },
  landscape: { position: { x: 1.5, y: 3.6, z: 9.8 }, target: { x: 0.2, y: 0.1, z: -5 }, fieldOfView: 34 },
};
// A left-footed kicker comes from the other side of the ball and would hide it, so the camera changes sides too.
export const CAMERA_SIDES: Record<Avatar3dFoot, 1 | -1> = { right: 1, left: -1 };
const PORTRAIT_ASPECT = 0.6;
const LANDSCAPE_ASPECT = 1.5;
const GOAL_MARGIN = 0.4;

function mixPoints(from: FieldPoint, to: FieldPoint, amount: number): FieldPoint {
  return { x: mix(from.x, to.x, amount), y: mix(from.y, to.y, amount), z: mix(from.z, to.z, amount) };
}

function placeOnSide(point: FieldPoint, dominantFoot: Avatar3dFoot): FieldPoint {
  return { ...point, x: point.x * CAMERA_SIDES[dominantFoot] };
}

/** `aspect` is width / height. The whole goal always fits in the width. */
export function getPenaltyFraming(
  aspect: number,
  dominantFoot: Avatar3dFoot,
  { portrait, landscape }: FramingPresets = PENALTY_FRAMING_PRESETS,
): PenaltyFraming {
  const amount = smoothStep(clamp01((aspect - PORTRAIT_ASPECT) / (LANDSCAPE_ASPECT - PORTRAIT_ASPECT)));
  const position = placeOnSide(mixPoints(portrait.position, landscape.position, amount), dominantFoot);
  const target = placeOnSide(mixPoints(portrait.target, landscape.target, amount), dominantFoot);
  const viewAngle = Math.atan2(target.x - position.x, position.z - target.z);
  const goalAngles = [-1, 1].map((side) => {
    const postX = side * (GOAL_HALF_WIDTH + GOAL_MARGIN);
    return Math.abs(Math.atan2(postX - position.x, position.z - GOAL_LINE_Z) - viewAngle);
  });
  const fieldOfViewForGoal = (2 * Math.atan(Math.tan(Math.max(...goalAngles)) / aspect) * 180) / Math.PI;
  return { position, target, fieldOfView: Math.max(mix(portrait.fieldOfView, landscape.fieldOfView, amount), fieldOfViewForGoal) };
}

const HIGHEST_PIXEL_RATIO = 2;
const LOW_QUALITY_HIGHEST_PIXEL_RATIO = 1.5;
// The scene fills the screen, so a large screen gets fewer pixels per point.
const MOST_PIXELS = 3_700_000;
const LOW_QUALITY_MOST_PIXELS = 900_000;

export function getPenaltyPixelRatio(width: number, height: number, devicePixelRatio: number, isLowQuality: boolean): number {
  const highest = isLowQuality ? LOW_QUALITY_HIGHEST_PIXEL_RATIO : HIGHEST_PIXEL_RATIO;
  const mostPixels = isLowQuality ? LOW_QUALITY_MOST_PIXELS : MOST_PIXELS;
  return Math.max(0.75, Math.min(highest, devicePixelRatio, Math.sqrt(mostPixels / (width * height))));
}
