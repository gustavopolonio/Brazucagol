import { mix } from "./motionMath.ts";
import { PENALTY_AREA_DEPTH } from "./penaltyField.ts";

/** Where a free kick is taken, seen from the middle of the goal line. */
export type FreeKickPlace = {
  // Radians away from the center line of the pitch: 0 is in front of the goal, and a positive one is to the right of a
  // right-footed kicker. A left-footed one gets the mirror (see moveKickStage).
  angle: number;
  // Meters from the ball to the middle of the goal line.
  distance: number;
};

export type FreeKickSide = "left" | "center" | "right";
/** From 0 up to 1, like Math.random. */
export type RandomSource = () => number;

export const LARGEST_FREE_KICK_ANGLE = (25 * Math.PI) / 180;
// So that the whole ball is clearly outside of the penalty area, where it would be a penalty.
const PENALTY_AREA_MARGIN = 0.5;
export const FARTHEST_FREE_KICK_DISTANCE = 24;

const SIDE_ANGLES: Record<FreeKickSide, number> = { left: -LARGEST_FREE_KICK_ANGLE, center: 0, right: LARGEST_FREE_KICK_ANGLE };

/** The line of the penalty area is parallel to the goal line, so from the side the ball has to be farther away. */
export function getNearestFreeKickDistance(angle: number): number {
  return (PENALTY_AREA_DEPTH + PENALTY_AREA_MARGIN) / Math.cos(angle);
}

/** Another place for each kick. `forcedSide` replaces the angle (penaltyDevelopmentOptions.ts). */
export function pickFreeKickPlace(random: RandomSource = Math.random, forcedSide: FreeKickSide | null = null): FreeKickPlace {
  const randomAngle = mix(-LARGEST_FREE_KICK_ANGLE, LARGEST_FREE_KICK_ANGLE, random());
  const angle = forcedSide === null ? randomAngle : SIDE_ANGLES[forcedSide];
  return { angle, distance: mix(getNearestFreeKickDistance(angle), FARTHEST_FREE_KICK_DISTANCE, random()) };
}
