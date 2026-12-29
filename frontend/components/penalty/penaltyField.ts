// Meters. The ball starts at x = 0, z = 0; the goal is towards -z and +x is the right side of whoever kicks.
export type FieldPoint = { x: number; y: number; z: number };
// A point of the plane of the goal, from the middle of the goal line.
export type GoalPoint = { x: number; y: number };

export const GOAL_LINE_Z = -11;
export const GOAL_HALF_WIDTH = 3.66;
export const GOAL_HEIGHT = 2.44;
// From the goal line to the line of the penalty area.
export const PENALTY_AREA_DEPTH = 16.5;
// The net leans: it is deeper at the grass than under the crossbar.
export const GOAL_DEPTH_AT_CROSSBAR = 1.5;
export const GOAL_DEPTH_AT_GRASS = 1.8;
// A little larger than a real ball, like the head of the avatar.
export const BALL_RADIUS = 0.13;
export const BALL_SPOT: FieldPoint = { x: 0, y: BALL_RADIUS, z: 0 };
export const GOALKEEPER_Z = GOAL_LINE_Z + 0.4;
export const AD_BOARDS_Z = GOAL_LINE_Z - 4.5;
// Over the lines of the pitch, which are painted a little above the grass.
export const SHADOW_HEIGHT = 0.012;

/**
 * How far a kick from here is turned around the middle of the goal line, in radians: 0 in front of the goal, positive to
 * the right. Whoever kicks, the wall and the curve of the ball are turned as much (`rotation.y` of three.js).
 */
export function getKickAngle(ballSpot: FieldPoint): number {
  return Math.atan2(ballSpot.x, ballSpot.z - GOAL_LINE_Z);
}

/** How far the goalkeeper is turned to look at the ball. He stands in front of the goal line, so it is a little more than the kick. */
export function getGoalkeeperFacingAngle(ballSpot: FieldPoint): number {
  return Math.atan2(ballSpot.x, ballSpot.z - GOALKEEPER_Z);
}

/** Turns a direction, or a way from one point to another, around the vertical axis. */
export function turnDirection({ x, y, z }: FieldPoint, angle: number): FieldPoint {
  const cosine = Math.cos(angle);
  const sine = Math.sin(angle);
  return { x: x * cosine + z * sine, y, z: z * cosine - x * sine };
}

/** How far behind the goal line the resting net is at this height. */
export function getNetDepth(height: number): number {
  return GOAL_DEPTH_AT_GRASS + ((GOAL_DEPTH_AT_CROSSBAR - GOAL_DEPTH_AT_GRASS) * height) / GOAL_HEIGHT;
}
