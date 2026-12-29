import type { AnimationClip } from "three";

import type { Avatar3dBuild, Avatar3dConfig, Avatar3dFoot } from "../avatar3d/avatar3dConfig.ts";
import { getThereAndBackClipSeconds, getThereAndBackDuration, type GuessSide } from "./goalkeeperGuess.ts";
import type { WallPlayer } from "./kickStage.ts";
import { clamp01, smoothStep } from "./motionMath.ts";
import { BALL_SPOT, getGoalkeeperFacingAngle, getKickAngle, GOALKEEPER_Z, turnDirection, type FieldPoint } from "./penaltyField.ts";
import { getPenaltyKickType, KICK_ACTIONS, type ClipStep, type KickActionId, type KickerClipName, type KickType } from "./penaltyKickTypes.ts";
import { getSecondsSincePhase, PENALTY_PHASE_SECONDS, type BallFlight, type KickMoments, type PenaltyOutcome, type PenaltySequence } from "./penaltySequence.ts";

// The clips and the numbers they carry are described in avatar-source/README-penalty-animations.md and README-freekick.md.

const WALL_STAND: ClipStep = { clipName: "wall_stand", fadeSeconds: 0, isLoop: true };
const WALL_KICK_FADE_SECONDS = 0.12;
// While he takes the step of the dive, before he leaves the grass.
const GOALKEEPER_TURN_SECONDS = 0.3;

const FOOT_CLIP_NAMES: Record<Avatar3dFoot, Record<KickerClipName, string>> = {
  right: {
    idle: "idle",
    penalty_kick_left: "penalty_kick_left",
    penalty_kick_center: "penalty_kick_center",
    penalty_kick_right: "penalty_kick_right",
    kicker_watch: "kicker_watch",
    freekick_idle: "freekick_idle",
    freekick_kick_left: "freekick_kick_left",
    freekick_kick_center: "freekick_kick_center",
    freekick_kick_right: "freekick_kick_right",
    freekick_watch: "freekick_watch",
  },
  // He starts on the other side of the ball, so he also waits in another place.
  left: {
    idle: "kicker_idle_left_footed",
    penalty_kick_left: "penalty_kick_left_footed_left",
    penalty_kick_center: "penalty_kick_left_footed_center",
    penalty_kick_right: "penalty_kick_left_footed_right",
    kicker_watch: "kicker_watch_left_footed",
    freekick_idle: "freekick_idle_left_footed",
    freekick_kick_left: "freekick_kick_left_footed_left",
    freekick_kick_center: "freekick_kick_left_footed_center",
    freekick_kick_right: "freekick_kick_left_footed_right",
    freekick_watch: "freekick_watch_left_footed",
  },
};
const BUILD_CLIP_SUFFIXES: Record<Avatar3dBuild, string> = { lean: "_lean", medium: "", fat: "_fat" };

export type Kicker = Pick<Avatar3dConfig, "build" | "dominantFoot">;

/**
 * Every clip of the kicker exists once for each foot and build: the legs of each build reach the ball and the grass in their
 * own way. Left and right in the names of the kicks are where the ball goes, with both feet.
 */
export function getKickerClipName(clipName: KickerClipName, { build, dominantFoot }: Kicker): string {
  return FOOT_CLIP_NAMES[dominantFoot][clipName] + BUILD_CLIP_SUFFIXES[build];
}

/** The loader of drei does not pass on what the file says about its clips, so it is taken from the text of the file. */
export function fillClipUserData(clips: readonly AnimationClip[], file: { animations?: readonly { extras?: Record<string, unknown> }[] }) {
  clips.forEach((clip, clipIndex) => Object.assign(clip.userData, file.animations?.[clipIndex]?.extras));
}

function getGoalkeeperSteps({ goalkeeperSteps }: KickType, outcome: PenaltyOutcome, guessSide: GuessSide): readonly ClipStep[] {
  const steps = goalkeeperSteps[outcome];
  return "left" in steps ? steps[guessSide] : steps;
}

/** The clips of this kick by the names of the kick types: the kicker's are already the ones of his foot and build. */
export type PenaltyClips = ReadonlyMap<string, AnimationClip>;

/** Fails when a clip is missing, so a wrong file is noticed before the player chooses and not in the middle of the kick. */
export function selectPenaltyClips(animations: readonly AnimationClip[], kicker: Kicker, actionId: KickActionId = "penalty"): PenaltyClips {
  const { kickTypes, kickerWait, goalkeeperWait, goalkeeperReady, wallClipNames } = KICK_ACTIONS[actionId];
  const selectClip = (clipName: string, fileClipName: string): [string, AnimationClip] => {
    const clip = animations.find(({ name }) => name === fileClipName);
    if (!clip) throw new Error(`There is no animation "${fileClipName}"`);
    return [clipName, clip];
  };
  const kickerSteps = [kickerWait, ...kickTypes.flatMap((kickType) => kickType.kickerSteps)];
  const goalkeeperSteps = [
    goalkeeperWait,
    ...(goalkeeperReady ? [goalkeeperReady.step] : []),
    ...kickTypes.flatMap(({ goalkeeperSteps: { saved, goal, missed } }) => [saved, missed, ...("left" in goal ? [goal.left, goal.right] : [goal])].flat()),
  ];
  return new Map([
    ...kickerSteps.map(({ clipName }) => selectClip(clipName, getKickerClipName(clipName, kicker))),
    ...goalkeeperSteps.map(({ clipName }) => selectClip(clipName, clipName)),
    ...wallClipNames.map((clipName) => selectClip(clipName, clipName)),
  ]);
}

function getClip(clips: PenaltyClips, clipName: string): AnimationClip {
  const clip = clips.get(clipName);
  if (!clip) throw new Error(`The animation "${clipName}" was not selected`);
  return clip;
}

function readSeconds(clip: AnimationClip, key: string): number {
  const seconds: unknown = clip.userData[key];
  if (typeof seconds !== "number") throw new Error(`The animation "${clip.name}" has no "${key}"`);
  return seconds;
}

function readNumbers(clip: AnimationClip, key: string, count: number): number[] {
  const numbers: unknown = clip.userData[key];
  if (!Array.isArray(numbers) || numbers.length !== count) throw new Error(`The animation "${clip.name}" has no "${key}"`);
  return numbers as number[];
}

function readPoint(clip: AnimationClip, key: string): FieldPoint {
  const [x, y, z] = readNumbers(clip, key, 3);
  return { x, y, z };
}

function getBallFlight(kickType: KickType, kickClip: AnimationClip): BallFlight {
  if ("target" in kickType) {
    const { target, missedTarget, curve } = kickType;
    return { seconds: PENALTY_PHASE_SECONDS.flight, target, missedTarget, curve };
  }
  const [targetX, targetY] = readNumbers(kickClip, "goalPoint", 2);
  const [missedX, missedY] = readNumbers(kickClip, "missedPoint", 2);
  const [sideways, upwards] = readNumbers(kickClip, "ballCurve", 2);
  return {
    seconds: readSeconds(kickClip, "flightSeconds"),
    target: { x: targetX, y: targetY },
    missedTarget: { x: missedX, y: missedY, hitsPost: false },
    curve: { sideways, upwards, turnsPerSecond: kickType.turnsPerSecond },
  };
}

function getKickMoments(kickType: KickType, clips: PenaltyClips): KickMoments {
  const kickClip = getClip(clips, kickType.kickerSteps[0].clipName);
  const savePlace = readPoint(getClip(clips, kickType.goalkeeperSteps.saved[0].clipName), "ballTouchPlace");
  return {
    contactSeconds: readSeconds(kickClip, "ballContactSeconds"),
    savePlace: { ...savePlace, z: GOALKEEPER_Z + savePlace.z },
    flight: getBallFlight(kickType, kickClip),
  };
}

/** What the clips say about each kick type, by its id. */
export function getAllKickMoments(clips: PenaltyClips, actionId: KickActionId = "penalty"): Record<string, KickMoments> {
  return Object.fromEntries(KICK_ACTIONS[actionId].kickTypes.map((kickType) => [kickType.id, getKickMoments(kickType, clips)]));
}

/** Where the kicker's group stands, turned to the goal, so that his foot meets the ball on its spot. The clips move him from there. */
export function getKickerPlace({ actionId, kickTypeId }: PenaltySequence, clips: PenaltyClips, ballSpot: FieldPoint = BALL_SPOT): FieldPoint {
  const { kickerSteps } = kickTypeId === null ? KICK_ACTIONS[actionId].kickTypes[0] : getPenaltyKickType(kickTypeId, actionId);
  // He is turned to the goal, so the way from the ball to him is the one from him to the ball, mirrored.
  const { x, y, z } = readPoint(getClip(clips, kickerSteps[0].clipName), "ballPlace");
  const fromBall = turnDirection({ x, y: -y, z }, getKickAngle(ballSpot));
  return { x: ballSpot.x + fromBall.x, y: ballSpot.y + fromBall.y, z: ballSpot.z + fromBall.z };
}

/** The ball between the gloves, in the space of the left hand, or null when this clip never holds it. */
export function getHeldBallInLeftHand(clip: AnimationClip): FieldPoint | null {
  return "heldBallInLeftHand" in clip.userData ? readPoint(clip, "heldBallInLeftHand") : null;
}

export type ClipPose = { clip: AnimationClip; seconds: number; weight: number };

// A clip and the seconds since it started: negative before that.
type StartedStep = { step: ClipStep; seconds: number };

function getStepDuration({ clipName, thereAndBack }: ClipStep, clips: PenaltyClips): number {
  return thereAndBack ? getThereAndBackDuration(thereAndBack) : getClip(clips, clipName).duration;
}

/** Each clip starts when the one before it ends, plus its delay. */
function playInARow(steps: readonly ClipStep[], clips: PenaltyClips, seconds: number): StartedStep[] {
  let stepSeconds = seconds;
  return steps.map((step) => {
    stepSeconds -= step.delaySeconds ?? 0;
    const startedStep = { step, seconds: stepSeconds };
    stepSeconds -= getStepDuration(step, clips);
    return startedStep;
  });
}

/**
 * What a character shows at a moment: one clip, or two while one turns into the next. It only depends on the time of the
 * sequence, so the foot and the gloves always meet the ball, also after slow frames.
 */
function getClipPoses(waitStep: ClipStep, startedSteps: readonly StartedStep[], clips: PenaltyClips, waitingSeconds: number): ClipPose[] {
  let poses = [getStepPose(waitStep, clips, waitingSeconds)];
  for (const { step, seconds } of startedSteps) {
    if (seconds < 0) break;
    const pose = getStepPose(step, clips, seconds);
    const weight = step.fadeSeconds === 0 ? 1 : clamp01(seconds / step.fadeSeconds);
    const previousPose = poses[poses.length - 1];
    poses = weight === 1 ? [pose] : [{ ...previousPose, weight: 1 - weight }, { ...pose, weight }];
  }
  return poses;
}

function getStepPose({ clipName, isLoop, thereAndBack }: ClipStep, clips: PenaltyClips, seconds: number): ClipPose {
  const clip = getClip(clips, clipName);
  if (thereAndBack) return { clip, seconds: getThereAndBackClipSeconds(thereAndBack, seconds), weight: 1 };
  return { clip, seconds: isLoop ? seconds % clip.duration : Math.min(seconds, clip.duration), weight: 1 };
}

export function getKickerPoses(sequence: PenaltySequence, clips: PenaltyClips, waitingSeconds: number): ClipPose[] {
  const { actionId, kickTypeId } = sequence;
  const steps = kickTypeId === null ? [] : getPenaltyKickType(kickTypeId, actionId).kickerSteps;
  return getClipPoses(KICK_ACTIONS[actionId].kickerWait, playInARow(steps, clips, getSecondsSincePhase(sequence, "kick")), clips, waitingSeconds);
}

/** He starts so that his gloves get to their place together with the ball, which is when "flight" ends, unless he is late. */
function getDiveSteps(sequence: PenaltySequence, clips: PenaltyClips, guessSide: GuessSide): StartedStep[] {
  const { actionId, kickTypeId, outcome } = sequence;
  if (kickTypeId === null || outcome === null) return [];
  const steps = getGoalkeeperSteps(getPenaltyKickType(kickTypeId, actionId), outcome, guessSide);
  const touchSeconds = readSeconds(getClip(clips, steps[0].clipName), "ballTouchSeconds");
  return playInARow(steps, clips, getSecondsSincePhase(sequence, "reaction") + touchSeconds);
}

/** `guessSide` is only for the kicks in which he guesses. */
export function getGoalkeeperPoses(sequence: PenaltySequence, clips: PenaltyClips, waitingSeconds: number, guessSide: GuessSide = "left"): ClipPose[] {
  const { goalkeeperWait, goalkeeperReady } = KICK_ACTIONS[sequence.actionId];
  const readySteps = goalkeeperReady ? [{ step: goalkeeperReady.step, seconds: getSecondsSincePhase(sequence, "kick") - goalkeeperReady.startSeconds }] : [];
  return getClipPoses(goalkeeperWait, [...readySteps, ...getDiveSteps(sequence, clips, guessSide)], clips, waitingSeconds);
}

/**
 * How far his group is turned, in radians. He looks at the ball until he dives or jumps, which is always along the goal line:
 * that is where the clips meet the ball. A guess leaves him where he was.
 */
export function getGoalkeeperTurnAngle(sequence: PenaltySequence, clips: PenaltyClips, ballSpot: FieldPoint, guessSide: GuessSide = "left"): number {
  const facingAngle = getGoalkeeperFacingAngle(ballSpot);
  const dive = getDiveSteps(sequence, clips, guessSide).at(0);
  if (!dive || dive.step.thereAndBack) return facingAngle;
  return facingAngle * (1 - smoothStep(dive.seconds / GOALKEEPER_TURN_SECONDS));
}

/** He starts so that the moment of the kick in his clip is the one in which the foot meets the ball, plus his delay. */
export function getWallPlayerPoses(sequence: PenaltySequence, clips: PenaltyClips, player: WallPlayer, waitingSeconds: number): ClipPose[] {
  const { clipName, delaySeconds, lookBackClipName, waitingOffsetSeconds } = player;
  const kickSeconds = readSeconds(getClip(clips, clipName), "kickSeconds");
  const steps: ClipStep[] = [
    { clipName, fadeSeconds: WALL_KICK_FADE_SECONDS, isLoop: false },
    { clipName: lookBackClipName, fadeSeconds: 0, isLoop: false },
  ];
  const startedSteps = playInARow(steps, clips, getSecondsSincePhase(sequence, "flight") + kickSeconds - delaySeconds);
  return getClipPoses(WALL_STAND, startedSteps, clips, waitingSeconds + waitingOffsetSeconds);
}
