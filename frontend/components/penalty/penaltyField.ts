// Meters. The ball starts at x = 0, z = 0; the goal is towards -z and +x is the right side of whoever kicks.
export type FieldPoint = { x: number; y: number; z: number };
// A point of the plane of the goal, from the middle of the goal line.
export type GoalPoint = { x: number; y: number };

export const GOAL_LINE_Z = -11;
export const GOAL_HALF_WIDTH = 3.66;
export const GOAL_HEIGHT = 2.44;
export const GOAL_DEPTH = 1.6;
export const POST_RADIUS = 0.06;
// A little larger than a real ball, like the head of the avatar.
export const BALL_RADIUS = 0.13;
export const BALL_SPOT: FieldPoint = { x: 0, y: BALL_RADIUS, z: 0 };
export const GOALKEEPER_Z = GOAL_LINE_Z + 0.4;
export const AD_BOARDS_Z = GOAL_LINE_Z - 4.5;
