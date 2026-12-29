import type { GoalPoint } from "./penaltyField.ts";

// The animations are looked up by these ids: the kicker's in kickerMotions.ts and the goalkeeper's in goalkeeperMotions.ts.
export type KickerAnimationId = "placeKick";
export type GoalkeeperAnimationId = "diveLeft" | "diveRight" | "catchCenter";

export type PenaltyKickType = {
  id: string;
  // Text of the button.
  label: string;
  // Where the ball crosses the goal line when it is a goal, and where the goalkeeper's hands meet it when he saves.
  target: GoalPoint;
  // Where the ball goes when the player misses.
  missedTarget: GoalPoint & { hitsPost: boolean };
  // How far the ball leaves the straight line in the middle of the flight, and how many times it turns per second.
  curve: { sideways: number; upwards: number; turnsPerSecond: number };
  kickerAnimation: KickerAnimationId;
  // Left and right are the sides of whoever kicks. "save" is the right guess, also used when the ball misses the goal.
  goalkeeperAnimations: { save: GoalkeeperAnimationId; beaten: GoalkeeperAnimationId };
};

// A new kick (low left, high right, chip...) is only a new entry here.
export const PENALTY_KICK_TYPES: readonly PenaltyKickType[] = [
  {
    id: "left",
    label: "Esquerda",
    target: { x: -2.75, y: 1.15 },
    missedTarget: { x: -4.7, y: 1.3, hitsPost: false },
    curve: { sideways: -0.45, upwards: 0.3, turnsPerSecond: 5 },
    kickerAnimation: "placeKick",
    goalkeeperAnimations: { save: "diveLeft", beaten: "diveRight" },
  },
  {
    id: "center",
    label: "Meio",
    target: { x: 0, y: 1.3 },
    missedTarget: { x: 0.3, y: 3.5, hitsPost: false },
    curve: { sideways: 0, upwards: 0.35, turnsPerSecond: 4 },
    kickerAnimation: "placeKick",
    goalkeeperAnimations: { save: "catchCenter", beaten: "diveRight" },
  },
  {
    id: "right",
    label: "Direita",
    target: { x: 2.75, y: 1.15 },
    missedTarget: { x: 3.66, y: 1.35, hitsPost: true },
    curve: { sideways: 0.45, upwards: 0.3, turnsPerSecond: 5 },
    kickerAnimation: "placeKick",
    goalkeeperAnimations: { save: "diveRight", beaten: "diveLeft" },
  },
];

export function getPenaltyKickType(kickTypeId: string): PenaltyKickType {
  const kickType = PENALTY_KICK_TYPES.find((candidate) => candidate.id === kickTypeId);
  if (!kickType) throw new Error(`Unknown penalty kick type: ${kickTypeId}`);
  return kickType;
}
