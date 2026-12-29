import type { GoalPoint } from "./penaltyField.ts";
import type { PenaltyOutcome } from "./penaltySequence.ts";

/** One clip of a character. Several in a row are played one after the other. */
export type ClipStep<ClipName extends string = string> = {
  clipName: ClipName;
  // How long the clip before it turns into this one. 0 when it starts in the pose in which the other ends.
  fadeSeconds: number;
  // Goes around until the scene closes. The others stop in their last pose.
  isLoop: boolean;
};

/** The clips of the kicker, by the names of the right-footed one of medium build. penaltyClips.ts finds the ones of the player. */
export type KickerClipName = "idle" | "penalty_kick_left" | "penalty_kick_center" | "penalty_kick_right" | "kicker_watch";

export type PenaltyKickType = {
  id: string;
  // Text of the button.
  label: string;
  // Where the ball crosses the goal line when it is a goal. When he saves, the clip of the goalkeeper says where.
  target: GoalPoint;
  // Where the ball goes when the player misses.
  missedTarget: GoalPoint & { hitsPost: boolean };
  // How far the ball leaves the straight line in the middle of the flight, and how many times it turns per second.
  curve: { sideways: number; upwards: number; turnsPerSecond: number };
  // The first clip has the moment of the contact with the ball.
  kickerSteps: readonly ClipStep<KickerClipName>[];
  // The first clip has the moment in which the gloves get to the ball. Left and right are the sides of whoever kicks.
  goalkeeperSteps: Record<PenaltyOutcome, readonly ClipStep[]>;
};

const KICK_LEFT: ClipStep<KickerClipName> = { clipName: "penalty_kick_left", fadeSeconds: 0.2, isLoop: false };
const KICK_CENTER: ClipStep<KickerClipName> = { clipName: "penalty_kick_center", fadeSeconds: 0.2, isLoop: false };
const KICK_RIGHT: ClipStep<KickerClipName> = { clipName: "penalty_kick_right", fadeSeconds: 0.2, isLoop: false };
const WATCH: ClipStep<KickerClipName> = { clipName: "kicker_watch", fadeSeconds: 0.2, isLoop: true };

const DIVE_LEFT: ClipStep = { clipName: "keeper_dive_left", fadeSeconds: 0.12, isLoop: false };
const DIVE_RIGHT: ClipStep = { clipName: "keeper_dive_right", fadeSeconds: 0.12, isLoop: false };
const JUMP: ClipStep = { clipName: "keeper_jump_center", fadeSeconds: 0.12, isLoop: false };
const HOLD_BALL_LEFT: ClipStep = { clipName: "keeper_save_pose_left", fadeSeconds: 0, isLoop: false };
const HOLD_BALL: ClipStep = { clipName: "keeper_save_pose", fadeSeconds: 0, isLoop: true };
const HOLD_BALL_RIGHT: ClipStep = { clipName: "keeper_save_pose_right", fadeSeconds: 0, isLoop: false };
const BEATEN_LEFT: ClipStep = { clipName: "keeper_beaten_left", fadeSeconds: 0, isLoop: false };
const BEATEN_RIGHT: ClipStep = { clipName: "keeper_beaten_right", fadeSeconds: 0, isLoop: false };
const STAND_READY: ClipStep = { clipName: "keeper_wait", fadeSeconds: 0.2, isLoop: true };

// A new kick (low left, high right, chip...) is only a new entry here, plus the names of its clips for each foot in penaltyClips.ts.
export const PENALTY_KICK_TYPES: readonly PenaltyKickType[] = [
  {
    id: "left",
    label: "Esquerda",
    target: { x: -2.75, y: 1.15 },
    missedTarget: { x: -4.7, y: 1.3, hitsPost: false },
    curve: { sideways: -0.45, upwards: 0.3, turnsPerSecond: 5 },
    kickerSteps: [KICK_LEFT, WATCH],
    goalkeeperSteps: { saved: [DIVE_LEFT, HOLD_BALL_LEFT], goal: [DIVE_RIGHT, BEATEN_RIGHT], missed: [DIVE_LEFT] },
  },
  {
    id: "center",
    label: "Meio",
    target: { x: 0, y: 1.3 },
    missedTarget: { x: 0.3, y: 3.5, hitsPost: false },
    curve: { sideways: 0, upwards: 0.35, turnsPerSecond: 4 },
    kickerSteps: [KICK_CENTER, WATCH],
    goalkeeperSteps: { saved: [JUMP, HOLD_BALL], goal: [DIVE_RIGHT, BEATEN_RIGHT], missed: [JUMP, STAND_READY] },
  },
  {
    id: "right",
    label: "Direita",
    target: { x: 2.75, y: 1.15 },
    missedTarget: { x: 3.66, y: 1.35, hitsPost: true },
    curve: { sideways: 0.45, upwards: 0.3, turnsPerSecond: 5 },
    kickerSteps: [KICK_RIGHT, WATCH],
    goalkeeperSteps: { saved: [DIVE_RIGHT, HOLD_BALL_RIGHT], goal: [DIVE_LEFT, BEATEN_LEFT], missed: [DIVE_RIGHT] },
  },
];

export function getPenaltyKickType(kickTypeId: string): PenaltyKickType {
  const kickType = PENALTY_KICK_TYPES.find((candidate) => candidate.id === kickTypeId);
  if (!kickType) throw new Error(`Unknown penalty kick type: ${kickTypeId}`);
  return kickType;
}
