import { clamp01, easeOut, mix, smoothStep } from "./motionMath.ts";
import { GOALKEEPER_Z, type FieldPoint, type GoalPoint } from "./penaltyField.ts";
import { getPenaltyKickType, type GoalkeeperAnimationId } from "./penaltyKickTypes.ts";
import { getSecondsSincePhase, PENALTY_PHASE_SECONDS, type PenaltySequence } from "./penaltySequence.ts";

// PLACEHOLDER until the goalkeeper's clips exist (#106): the whole body is moved and turned by code.
type GoalkeeperMotion = {
  // Radians the body tips over, positive to the right of whoever kicks: when the hands arrive and lying on the grass.
  reachTilt: number;
  landedTilt: number;
  // From the feet to the hands: along the body and in front of it.
  reachLength: number;
  reachForwards: number;
  // Where the hands go when he does not go for the ball.
  defaultReach: GoalPoint;
  // Direction of the arms: x is outwards, y is towards the head and z is forwards.
  armDirection: readonly [number, number, number];
};

const GOALKEEPER_MOTIONS: Record<GoalkeeperAnimationId, GoalkeeperMotion> = {
  diveLeft: { reachTilt: -1.15, landedTilt: -1.5, reachLength: 2, reachForwards: 0.16, defaultReach: { x: -2.6, y: 1 }, armDirection: [0.1, 1, 0.25] },
  diveRight: { reachTilt: 1.15, landedTilt: 1.5, reachLength: 2, reachForwards: 0.16, defaultReach: { x: 2.6, y: 1 }, armDirection: [0.1, 1, 0.25] },
  catchCenter: { reachTilt: 0, landedTilt: 0, reachLength: 1.24, reachForwards: 0.52, defaultReach: { x: 0, y: 1.3 }, armDirection: [-0.12, -0.12, 1] },
};

const READY_ARM_DIRECTION: readonly [number, number, number] = [0.62, -0.62, 0.45];
// Half of the body on the grass, when he lies on his side.
const LYING_HEIGHT = 0.26;
const LANDING_SECONDS = 0.4;
const LANDING_SLIDE = 0.25;
const SAVE_DELAY_SECONDS = 0.04;
// He goes to the wrong side and also late.
const BEATEN_DELAY_SECONDS = 0.14;
const DIVE_SECONDS = PENALTY_PHASE_SECONDS.flight - SAVE_DELAY_SECONDS;
const SIDE_STEP_DISTANCE = 0.14;
const SIDE_STEPS_PER_SECOND = 0.45;
const READY_CROUCH_ANGLE = 0.3;
const TAKE_OFF_CROUCH_ANGLE = 0.62;

export type GoalkeeperState = {
  // The feet.
  position: FieldPoint;
  tilt: number;
  // Radians each thigh goes forwards while he waits, with the knees folded the double.
  crouchAngle: number;
  armDirection: readonly [number, number, number];
  // Middle of both hands.
  hands: FieldPoint;
};

/** Where his body meets the ball, so that the ball ends exactly in his hands. */
export function getSavePoint(kickTypeId: string): FieldPoint {
  const { target, goalkeeperAnimations } = getPenaltyKickType(kickTypeId);
  return { ...target, z: GOALKEEPER_Z + GOALKEEPER_MOTIONS[goalkeeperAnimations.save].reachForwards };
}

function mixDirections(from: readonly [number, number, number], to: readonly [number, number, number], amount: number): [number, number, number] {
  return [mix(from[0], to[0], amount), mix(from[1], to[1], amount), mix(from[2], to[2], amount)];
}

/** `waitingSeconds` only moves him from side to side before the kick. */
export function getGoalkeeperState(sequence: PenaltySequence, waitingSeconds: number): GoalkeeperState {
  const { outcome, kickTypeId } = sequence;
  const kickSeconds = getSecondsSincePhase(sequence, "kick");
  const flightSeconds = getSecondsSincePhase(sequence, "flight");
  // He stops in the middle while the kicker runs.
  const settling = 1 - smoothStep(getSecondsSincePhase(sequence, "runUp") / PENALTY_PHASE_SECONDS.runUp);
  const waitingX = Math.sin(waitingSeconds * SIDE_STEPS_PER_SECOND * Math.PI * 2) * SIDE_STEP_DISTANCE * settling;

  const kickType = kickTypeId === null ? null : getPenaltyKickType(kickTypeId);
  const isBeaten = outcome === "goal";
  const motion = GOALKEEPER_MOTIONS[kickType?.goalkeeperAnimations[isBeaten ? "beaten" : "save"] ?? "catchCenter"];
  const reach = kickType && outcome === "saved" ? kickType.target : motion.defaultReach;

  const diveSeconds = flightSeconds - (isBeaten ? BEATEN_DELAY_SECONDS : SAVE_DELAY_SECONDS);
  const dive = easeOut(diveSeconds / DIVE_SECONDS);
  const landing = clamp01((diveSeconds - DIVE_SECONDS) / LANDING_SECONDS);
  const reachPosition = {
    x: reach.x - Math.sin(motion.reachTilt) * motion.reachLength,
    y: Math.max(0, reach.y - Math.cos(motion.reachTilt) * motion.reachLength),
  };
  const landedY = LYING_HEIGHT * Math.abs(Math.sin(motion.landedTilt));
  // He falls faster and faster.
  const x = mix(waitingX, reachPosition.x, dive) + Math.sign(motion.landedTilt) * LANDING_SLIDE * easeOut(landing);
  const y = mix(reachPosition.y * dive, landedY, landing ** 2);
  const tilt = mix(motion.reachTilt * dive, motion.landedTilt, landing ** 2);
  const takeOff = smoothStep(kickSeconds / PENALTY_PHASE_SECONDS.kick) * (1 - dive);

  return {
    position: { x, y, z: GOALKEEPER_Z },
    tilt,
    crouchAngle: mix(READY_CROUCH_ANGLE, 0.08, dive) + (TAKE_OFF_CROUCH_ANGLE - READY_CROUCH_ANGLE) * takeOff,
    armDirection: mixDirections(READY_ARM_DIRECTION, motion.armDirection, smoothStep(dive * 1.3)),
    hands: {
      x: x + Math.sin(tilt) * motion.reachLength,
      y: y + Math.cos(tilt) * motion.reachLength,
      z: GOALKEEPER_Z + motion.reachForwards,
    },
  };
}
