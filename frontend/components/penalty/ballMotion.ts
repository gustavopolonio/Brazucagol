import type { DesignedKick, KickStage } from "./kickStage.ts";
import { clamp01, mix } from "./motionMath.ts";
import { AD_BOARDS_Z, BALL_RADIUS, BALL_SPOT, getKickAngle, getNetDepth, GOAL_DEPTH_AT_GRASS, GOAL_HALF_WIDTH, GOAL_LINE_Z, turnDirection, type FieldPoint } from "./penaltyField.ts";
import { getKickMoments, getSecondsSincePhase, type BallFlight, type KickMoments, type PenaltyOutcome, type PenaltySequence } from "./penaltySequence.ts";

const GRAVITY = 9.8;
const BOUNCE_STRENGTH = 0.45;
const SMALLEST_BOUNCE_SPEED = 0.4;
// The net gives way where the ball hits it, swings back and pushes the ball, which comes back a little while it falls.
// The model has one moving net for each part of the goal (avatar-source/README-penalty-scene.md): x is its middle.
const NET_HITS = [
  { morphName: "net_hit_left", x: -2.88 },
  { morphName: "net_hit_center", x: 0 },
  { morphName: "net_hit_right", x: 2.88 },
];
export const NET_BULGE_DEPTH = 0.55;
const NET_BULGE_SPEED = 22;
const NET_SETTLING_SPEED = 3.2;
const NET_REBOUND_DISTANCE = 0.45;
const NET_REBOUND_SECONDS = 0.7;
// After the post: back to the pitch and outwards.
const POST_REBOUND_SPEED = { x: 1.6, y: 1.2, z: 4.6 };
// The middle of a ball that misses stays this far from the center line while it passes by the net.
const NEAREST_X_BESIDE_NET = GOAL_HALF_WIDTH + 0.35;
// Behind the goal the crowd hides it.
const VANISHING_Z = AD_BOARDS_Z - 3;

type Curve = Pick<BallFlight["curve"], "sideways" | "upwards">;

export type BallState = {
  position: FieldPoint;
  // Radians it has turned.
  rotation: number;
  // Seconds since the ball touched the net, or null.
  netSeconds: number | null;
  // From now on the gloves of the goalkeeper move it, and `position` is only where they caught it.
  isHeld: boolean;
};

/** How much of the deepest bulge the net has: 0 to 1. */
function getNetStrength(netSeconds: number): number {
  return (1 - Math.exp(-NET_BULGE_SPEED * netSeconds)) * Math.exp(-NET_SETTLING_SPEED * netSeconds);
}

/** Which part of the net moves, and how much. */
export function getNetHit({ position, netSeconds }: BallState): { morphName: string; strength: number } | null {
  if (netSeconds === null) return null;
  const nearest = NET_HITS.reduce((best, candidate) => (Math.abs(candidate.x - position.x) < Math.abs(best.x - position.x) ? candidate : best));
  return { morphName: nearest.morphName, strength: getNetStrength(netSeconds) };
}

/** Height of a ball that is falling and bouncing on the grass. */
export function getBounceHeight(startHeight: number, startSpeed: number, seconds: number): number {
  let height = Math.max(0, startHeight - BALL_RADIUS);
  let speed = startSpeed;
  let secondsLeft = seconds;
  while (true) {
    const secondsToGrass = (speed + Math.sqrt(speed * speed + 2 * GRAVITY * height)) / GRAVITY;
    if (secondsLeft < secondsToGrass) return BALL_RADIUS + height + speed * secondsLeft - (GRAVITY * secondsLeft * secondsLeft) / 2;
    secondsLeft -= secondsToGrass;
    speed = (GRAVITY * secondsToGrass - speed) * BOUNCE_STRENGTH;
    height = 0;
    if (speed < SMALLEST_BOUNCE_SPEED) return BALL_RADIUS;
  }
}

function getFlightEnd({ flight: { target, missedTarget }, savePlace }: KickMoments, outcome: PenaltyOutcome): FieldPoint {
  if (outcome === "saved") return savePlace;
  const { x, y } = outcome === "goal" ? target : missedTarget;
  return { x, y, z: GOAL_LINE_Z + (outcome === "missed" && missedTarget.hitsPost ? BALL_RADIUS : 0) };
}

/** How much of its curve the ball has at a moment of the flight: all of it in the middle. */
function getCurveAmount(progress: number): number {
  return 4 * progress * (1 - progress);
}

/** The curve that takes the ball past the wall where it passed in the kick of the file, in front of the same player and as high. */
function fitCurveToPlace({ sideways, upwards }: Curve, flightEnd: FieldPoint, ballSpot: FieldPoint, { ballDistance, wallDistance }: DesignedKick): Curve {
  const endFromGoal = { ...flightEnd, z: flightEnd.z - GOAL_LINE_Z };
  // The same end, seen from the place of this kick.
  const end = turnDirection(endFromGoal, -getKickAngle(ballSpot));
  const kickDistance = Math.hypot(ballSpot.x, ballSpot.z - GOAL_LINE_Z);
  const designedProgress = wallDistance / (ballDistance - endFromGoal.z);
  const progress = wallDistance / (kickDistance - end.z);
  const designedAmount = getCurveAmount(designedProgress);
  const wallPlace = {
    x: endFromGoal.x * designedProgress + sideways * designedAmount,
    y: mix(ballSpot.y, end.y, designedProgress) + upwards * designedAmount,
  };
  const amount = getCurveAmount(progress);
  return { sideways: (wallPlace.x - end.x * progress) / amount, upwards: (wallPlace.y - mix(ballSpot.y, end.y, progress)) / amount };
}

/** "Sideways" is seen from the kicker. */
function getCurveReach({ sideways, upwards }: Curve, ballSpot: FieldPoint): FieldPoint {
  return turnDirection({ x: sideways, y: upwards, z: 0 }, getKickAngle(ballSpot));
}

function getFlightPoint(ballSpot: FieldPoint, curveReach: FieldPoint, flightEnd: FieldPoint, progress: number): FieldPoint {
  const curveAmount = getCurveAmount(progress);
  return {
    x: mix(ballSpot.x, flightEnd.x, progress) + curveReach.x * curveAmount,
    y: mix(ballSpot.y, flightEnd.y, progress) + curveReach.y * curveAmount,
    z: mix(ballSpot.z, flightEnd.z, progress) + curveReach.z * curveAmount,
  };
}

/** Meters per second when it gets to the end of the flight. */
function getSpeedAtEnd(ballSpot: FieldPoint, curveReach: FieldPoint, flightEnd: FieldPoint, seconds: number): FieldPoint {
  return {
    x: (flightEnd.x - ballSpot.x - 4 * curveReach.x) / seconds,
    y: (flightEnd.y - ballSpot.y - 4 * curveReach.y) / seconds,
    z: (flightEnd.z - ballSpot.z - 4 * curveReach.z) / seconds,
  };
}

/** From the side, a ball that passes by the post would go through the net behind it: then it turns only as much as it needs to pass by. */
function keepOutsideOfNet(speed: FieldPoint, flightEnd: FieldPoint): FieldPoint {
  const side = Math.sign(flightEnd.x);
  const distanceToSide = Math.abs(flightEnd.x);
  if (distanceToSide < GOAL_HALF_WIDTH) return speed;
  const secondsBesideNet = GOAL_DEPTH_AT_GRASS / -speed.z;
  return { ...speed, x: side * Math.max(side * speed.x, (NEAREST_X_BESIDE_NET - distanceToSide) / secondsBesideNet) };
}

/** What the way of the ball needs to know about where the kick is taken. */
export type BallStage = Pick<KickStage, "ballSpot" | "designedKick">;

const PENALTY_BALL_STAGE: BallStage = { ballSpot: BALL_SPOT, designedKick: null };

export function getBallState(sequence: PenaltySequence, { ballSpot, designedKick }: BallStage = PENALTY_BALL_STAGE): BallState {
  const { outcome } = sequence;
  const kickMoments = getKickMoments(sequence);
  const flightSeconds = getSecondsSincePhase(sequence, "flight");
  if (kickMoments === null || outcome === null || flightSeconds <= 0) return { position: ballSpot, rotation: 0, netSeconds: null, isHeld: false };

  const { curve, missedTarget, seconds: secondsToGoal } = kickMoments.flight;
  const flightEnd = getFlightEnd(kickMoments, outcome);
  const curveReach = getCurveReach(designedKick ? fitCurveToPlace(curve, flightEnd, ballSpot, designedKick) : curve, ballSpot);
  const progress = clamp01(flightSeconds / secondsToGoal);
  const secondsAfterFlight = flightSeconds - secondsToGoal;
  const getRotation = (turningSeconds: number) => turningSeconds * curve.turnsPerSecond * Math.PI * 2;
  if (secondsAfterFlight <= 0) {
    return { position: getFlightPoint(ballSpot, curveReach, flightEnd, progress), rotation: getRotation(flightSeconds), netSeconds: null, isHeld: false };
  }

  if (outcome === "saved") {
    return { position: flightEnd, rotation: getRotation(secondsToGoal), netSeconds: null, isHeld: true };
  }

  if (outcome === "missed" && missedTarget.hitsPost) {
    const side = Math.sign(flightEnd.x);
    return {
      position: {
        x: flightEnd.x + side * POST_REBOUND_SPEED.x * secondsAfterFlight,
        y: getBounceHeight(flightEnd.y, POST_REBOUND_SPEED.y, secondsAfterFlight),
        z: flightEnd.z + POST_REBOUND_SPEED.z * secondsAfterFlight * (1 - 0.18 * secondsAfterFlight),
      },
      rotation: getRotation(secondsToGoal - secondsAfterFlight / 2),
      netSeconds: null,
      isHeld: false,
    };
  }

  // It keeps the direction it had when it crossed the line. Inside of the goal that is the one of the kick of the file, from
  // any place: the net only moves in three places, and from the side the ball would go through the net of the other side.
  const speed = outcome === "goal" && designedKick
    ? getSpeedAtEnd({ ...ballSpot, x: 0, z: GOAL_LINE_Z + designedKick.ballDistance }, { x: curve.sideways, y: curve.upwards, z: 0 }, flightEnd, secondsToGoal)
    : keepOutsideOfNet(getSpeedAtEnd(ballSpot, curveReach, flightEnd, secondsToGoal), flightEnd);
  const freeDepth = outcome === "goal" ? getNetDepth(flightEnd.y) - BALL_RADIUS : GOAL_LINE_Z - VANISHING_Z;
  const freeSeconds = Math.min(secondsAfterFlight, freeDepth / -speed.z);
  const stopped = { x: flightEnd.x + speed.x * freeSeconds, y: getBounceHeight(flightEnd.y, speed.y, freeSeconds), z: flightEnd.z + speed.z * freeSeconds };
  if (freeSeconds === secondsAfterFlight) return { position: stopped, rotation: getRotation(flightSeconds), netSeconds: null, isHeld: false };

  const stoppedSeconds = secondsAfterFlight - freeSeconds;
  const rebound = NET_REBOUND_DISTANCE * (1 - (1 - clamp01(stoppedSeconds / NET_REBOUND_SECONDS)) ** 2);
  const bulge = outcome === "goal" ? NET_BULGE_DEPTH * getNetStrength(stoppedSeconds) : 0;
  return {
    position: { x: stopped.x, y: getBounceHeight(stopped.y, 0, stoppedSeconds), z: stopped.z - bulge + rebound },
    rotation: getRotation(secondsToGoal + freeSeconds),
    netSeconds: outcome === "goal" ? stoppedSeconds : null,
    isHeld: false,
  };
}
