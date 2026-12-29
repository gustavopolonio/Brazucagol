import { clamp01, mix, readKeyframes, smoothStep, type Keyframe } from "./motionMath.ts";
import type { KickerAnimationId } from "./penaltyKickTypes.ts";
import { getSecondsSincePhase, PENALTY_PHASE_SECONDS, type PenaltySequence } from "./penaltySequence.ts";

// PLACEHOLDER until the kick clips of the avatar exist (#106): the leg is swung by code.
// Seconds are counted from the moment the foot meets the ball and angles are degrees.
type KickerMotion = {
  // Positive = forwards.
  thighAngles: readonly Keyframe[];
  // Positive = folded.
  kneeAngles: readonly Keyframe[];
  // Positive = leaning forwards.
  spineAngles: readonly Keyframe[];
  // How much this pose replaces the one of the clip.
  weights: readonly Keyframe[];
};

const KICKER_MOTIONS: Record<KickerAnimationId, KickerMotion> = {
  placeKick: {
    thighAngles: [[-0.35, 0], [-0.14, -48], [0, 22], [0.16, 72], [0.55, 0]],
    kneeAngles: [[-0.35, 25], [-0.14, 95], [0, 18], [0.16, 8], [0.55, 4]],
    spineAngles: [[-0.35, 6], [-0.14, -8], [0, 12], [0.16, 18], [0.55, 0]],
    weights: [[-0.35, 0], [-0.22, 1], [0.35, 1], [0.6, 0]],
  },
};

// The kicker comes from behind and from the left of the ball, and stops with his right foot at it.
const START = { x: -0.52, z: 2.6 };
const LAST_STEP = { x: -0.21, z: 0.8 };
const STRIKE = { x: -0.13, z: 0.32 };
const RUN_ANGLE = Math.atan2(LAST_STEP.x - START.x, LAST_STEP.z - START.z);
const GOAL_ANGLE = Math.PI;

export type KickerState = {
  x: number;
  z: number;
  // Radians around the vertical axis.
  turn: number;
  animation: "idle" | "run";
  swing: { thighAngle: number; kneeAngle: number; spineAngle: number; weight: number };
};

export function getKickerState(sequence: PenaltySequence, animationId: KickerAnimationId): KickerState {
  const runProgress = clamp01(getSecondsSincePhase(sequence, "runUp") / PENALTY_PHASE_SECONDS.runUp);
  const strikeProgress = clamp01(getSecondsSincePhase(sequence, "kick") / PENALTY_PHASE_SECONDS.kick);
  // A short acceleration and then a constant speed: the last step continues at the speed of the run.
  const runDistance = runProgress * (0.4 + 0.6 * runProgress);
  const motion = KICKER_MOTIONS[animationId];
  const contactSeconds = getSecondsSincePhase(sequence, "flight");
  return {
    x: mix(mix(START.x, LAST_STEP.x, runDistance), STRIKE.x, strikeProgress),
    z: mix(mix(START.z, LAST_STEP.z, runDistance), STRIKE.z, strikeProgress),
    turn: mix(RUN_ANGLE, GOAL_ANGLE, smoothStep(strikeProgress)),
    animation: sequence.phase === "runUp" ? "run" : "idle",
    swing: {
      thighAngle: readKeyframes(motion.thighAngles, contactSeconds),
      kneeAngle: readKeyframes(motion.kneeAngles, contactSeconds),
      spineAngle: readKeyframes(motion.spineAngles, contactSeconds),
      weight: readKeyframes(motion.weights, contactSeconds),
    },
  };
}
