import type { GuessSide, ThereAndBack } from "./goalkeeperGuess.ts";
import type { GoalPoint } from "./penaltyField.ts";
import type { PenaltyOutcome } from "./penaltySequence.ts";

/** What the player can take in this scene. */
export type KickActionId = "penalty" | "free_kick";

/** One clip of a character. Several in a row are played one after the other. */
export type ClipStep<ClipName extends string = string> = {
  clipName: ClipName;
  // How long the clip before it turns into this one. 0 when it starts in the pose in which the other ends.
  fadeSeconds: number;
  // Goes around until the scene closes. The others stop in their last pose.
  isLoop: boolean;
  // How much later it starts (before, when negative) than right after the clip before it. For the first clip of the
  // goalkeeper: than when he gets to the ball in time.
  delaySeconds?: number;
  // Instead of the whole clip.
  thereAndBack?: ThereAndBack;
};

type GoalkeeperSteps = readonly ClipStep[];

/** The clips of the kicker, by the names of the right-footed one of medium build. penaltyClips.ts finds the ones of the player. */
export type KickerClipName =
  | "idle"
  | "penalty_kick_left"
  | "penalty_kick_center"
  | "penalty_kick_right"
  | "kicker_watch"
  | "freekick_idle"
  | "freekick_kick_left"
  | "freekick_kick_center"
  | "freekick_kick_right"
  | "freekick_watch";

type KickTypeBase = {
  id: string;
  // Text of the button.
  label: string;
  // Side of the goal, for the arrow of the button.
  direction: "left" | "center" | "right";
  // The first clip has the moment of the contact with the ball.
  kickerSteps: readonly ClipStep<KickerClipName>[];
};

export type PenaltyKickType = KickTypeBase & {
  // The first clip has the moment in which the gloves get to the ball. Left and right are the sides of whoever kicks.
  goalkeeperSteps: Record<PenaltyOutcome, GoalkeeperSteps>;
  // Where the ball crosses the goal line when it is a goal. When he saves, the clip of the goalkeeper says where.
  target: GoalPoint;
  // Where the ball goes when the player misses.
  missedTarget: GoalPoint & { hitsPost: boolean };
  // How far the ball leaves the straight line in the middle of the flight, and how many times it turns per second.
  curve: { sideways: number; upwards: number; turnsPerSecond: number };
};

/** The way of the ball depends on the foot (over the wall or around it), so the clip of the kick says it. */
export type FreeKickType = KickTypeBase & {
  turnsPerSecond: number;
  // When he guesses a side, there are steps for each one.
  goalkeeperSteps: Record<PenaltyOutcome, GoalkeeperSteps> | (Record<"saved" | "missed", GoalkeeperSteps> & { goal: Record<GuessSide, GoalkeeperSteps> });
};

export type KickType = PenaltyKickType | FreeKickType;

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
    direction: "left",
    target: { x: -2.75, y: 1.15 },
    missedTarget: { x: -4.7, y: 1.3, hitsPost: false },
    curve: { sideways: -0.45, upwards: 0.3, turnsPerSecond: 5 },
    kickerSteps: [KICK_LEFT, WATCH],
    goalkeeperSteps: { saved: [DIVE_LEFT, HOLD_BALL_LEFT], goal: [DIVE_RIGHT, BEATEN_RIGHT], missed: [DIVE_LEFT] },
  },
  {
    id: "center",
    label: "Meio",
    direction: "center",
    target: { x: 0, y: 1.3 },
    missedTarget: { x: 0.3, y: 3.5, hitsPost: false },
    curve: { sideways: 0, upwards: 0.35, turnsPerSecond: 4 },
    kickerSteps: [KICK_CENTER, WATCH],
    goalkeeperSteps: { saved: [JUMP, HOLD_BALL], goal: [DIVE_RIGHT, BEATEN_RIGHT], missed: [JUMP, STAND_READY] },
  },
  {
    id: "right",
    label: "Direita",
    direction: "right",
    target: { x: 2.75, y: 1.15 },
    missedTarget: { x: 3.66, y: 1.35, hitsPost: true },
    curve: { sideways: 0.45, upwards: 0.3, turnsPerSecond: 5 },
    kickerSteps: [KICK_RIGHT, WATCH],
    goalkeeperSteps: { saved: [DIVE_RIGHT, HOLD_BALL_RIGHT], goal: [DIVE_LEFT, BEATEN_LEFT], missed: [DIVE_RIGHT] },
  },
];

const FREE_KICK_LEFT: ClipStep<KickerClipName> = { clipName: "freekick_kick_left", fadeSeconds: 0.2, isLoop: false };
const FREE_KICK_CENTER: ClipStep<KickerClipName> = { clipName: "freekick_kick_center", fadeSeconds: 0.2, isLoop: false };
const FREE_KICK_RIGHT: ClipStep<KickerClipName> = { clipName: "freekick_kick_right", fadeSeconds: 0.2, isLoop: false };
const FREE_KICK_WATCH: ClipStep<KickerClipName> = { clipName: "freekick_watch", fadeSeconds: 0.2, isLoop: true };

// The ball of a free kick takes longer, so the goalkeeper always sees where it goes. When it is a goal he dives to that side too late.
const LATE_DIVE_SECONDS = 0.2;
const LATE_DIVE_LEFT: ClipStep = { ...DIVE_LEFT, delaySeconds: LATE_DIVE_SECONDS };
const LATE_DIVE_RIGHT: ClipStep = { ...DIVE_RIGHT, delaySeconds: LATE_DIVE_SECONDS };
// And in the middle he takes a step to a side, and is still coming back when the ball passes beside him.
const GUESS = { delaySeconds: -0.05, thereAndBack: { clipSeconds: 0.28, thereSeconds: 0.45, pauseSeconds: 0.1, backSeconds: 0.45 } };
const GUESS_LEFT: ClipStep = { ...DIVE_LEFT, ...GUESS };
const GUESS_RIGHT: ClipStep = { ...DIVE_RIGHT, ...GUESS };
const BEATEN: ClipStep = { clipName: "keeper_beaten", fadeSeconds: 0.12, isLoop: false };

// The goalkeeper saves with the clips of the penalty (avatar-source/README-freekick.md).
export const FREE_KICK_TYPES: readonly FreeKickType[] = [
  {
    id: "left",
    label: "Esquerda",
    direction: "left",
    turnsPerSecond: 5,
    kickerSteps: [FREE_KICK_LEFT, FREE_KICK_WATCH],
    goalkeeperSteps: { saved: [DIVE_LEFT, HOLD_BALL_LEFT], goal: [LATE_DIVE_LEFT, BEATEN_LEFT], missed: [DIVE_LEFT, BEATEN_LEFT] },
  },
  {
    id: "center",
    label: "Meio",
    direction: "center",
    turnsPerSecond: 4,
    kickerSteps: [FREE_KICK_CENTER, FREE_KICK_WATCH],
    goalkeeperSteps: {
      saved: [JUMP, HOLD_BALL],
      goal: { left: [GUESS_LEFT, BEATEN], right: [GUESS_RIGHT, BEATEN] },
      missed: [JUMP, STAND_READY],
    },
  },
  {
    id: "right",
    label: "Direita",
    direction: "right",
    turnsPerSecond: 5,
    kickerSteps: [FREE_KICK_RIGHT, FREE_KICK_WATCH],
    goalkeeperSteps: { saved: [DIVE_RIGHT, HOLD_BALL_RIGHT], goal: [LATE_DIVE_RIGHT, BEATEN_RIGHT], missed: [DIVE_RIGHT, BEATEN_RIGHT] },
  },
];

export type KickAction = {
  kickTypes: readonly KickType[];
  // The clips from the opening of the scene until the kick.
  kickerWait: ClipStep<KickerClipName>;
  goalkeeperWait: ClipStep;
  // How the goalkeeper gets ready during the run-up, or null when he already waits ready.
  goalkeeperReady: { step: ClipStep; startSeconds: number } | null;
  // The clips of the wall. Which player does what is in the model (kickStage.ts).
  wallClipNames: readonly string[];
};

export const KICK_ACTIONS: Record<KickActionId, KickAction> = {
  penalty: {
    kickTypes: PENALTY_KICK_TYPES,
    kickerWait: { clipName: "idle", fadeSeconds: 0, isLoop: true },
    goalkeeperWait: { clipName: "keeper_wait", fadeSeconds: 0, isLoop: true },
    goalkeeperReady: null,
    wallClipNames: [],
  },
  free_kick: {
    kickTypes: FREE_KICK_TYPES,
    kickerWait: { clipName: "freekick_idle", fadeSeconds: 0, isLoop: true },
    goalkeeperWait: { clipName: "freekick_keeper_wait", fadeSeconds: 0, isLoop: true },
    goalkeeperReady: { step: { ...STAND_READY, fadeSeconds: 0.4 }, startSeconds: 0.5 },
    wallClipNames: ["wall_stand", "wall_jump", "wall_flinch", "wall_look_back_left", "wall_look_back_right"],
  },
};

export function getPenaltyKickType(kickTypeId: string): PenaltyKickType;
export function getPenaltyKickType(kickTypeId: string, actionId: KickActionId): KickType;
export function getPenaltyKickType(kickTypeId: string, actionId: KickActionId = "penalty"): KickType {
  const kickType = KICK_ACTIONS[actionId].kickTypes.find((candidate) => candidate.id === kickTypeId);
  if (!kickType) throw new Error(`Unknown ${actionId} kick type: ${kickTypeId}`);
  return kickType;
}
