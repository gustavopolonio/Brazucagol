import type { AnimationClip } from "three";

import type { Avatar3dBuild, Avatar3dConfig, Avatar3dFoot } from "../avatar3d/avatar3dConfig.ts";
import { clamp01 } from "./motionMath.ts";
import { BALL_SPOT, GOALKEEPER_Z, type FieldPoint } from "./penaltyField.ts";
import { getPenaltyKickType, PENALTY_KICK_TYPES, type ClipStep, type KickerClipName, type PenaltyKickType } from "./penaltyKickTypes.ts";
import { getSecondsSincePhase, type KickMoments, type PenaltySequence } from "./penaltySequence.ts";

// The clips and the numbers they carry are described in avatar-source/README-penalty-animations.md.

// The clips before the kick, from the opening of the scene on.
const KICKER_WAIT: ClipStep<KickerClipName> = { clipName: "idle", fadeSeconds: 0, isLoop: true };
const GOALKEEPER_WAIT: ClipStep = { clipName: "keeper_wait", fadeSeconds: 0, isLoop: true };

const FOOT_CLIP_NAMES: Record<Avatar3dFoot, Record<KickerClipName, string>> = {
  right: {
    idle: "idle",
    penalty_kick_left: "penalty_kick_left",
    penalty_kick_center: "penalty_kick_center",
    penalty_kick_right: "penalty_kick_right",
    kicker_watch: "kicker_watch",
  },
  // He starts on the other side of the ball, so he also waits in another place.
  left: {
    idle: "kicker_idle_left_footed",
    penalty_kick_left: "penalty_kick_left_footed_left",
    penalty_kick_center: "penalty_kick_left_footed_center",
    penalty_kick_right: "penalty_kick_left_footed_right",
    kicker_watch: "kicker_watch_left_footed",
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

/** The clips of this penalty by the names of the kick types: the kicker's are already the ones of his foot and build. */
export type PenaltyClips = ReadonlyMap<string, AnimationClip>;

/** Fails when a clip is missing, so a wrong file is noticed before the player chooses and not in the middle of the kick. */
export function selectPenaltyClips(animations: readonly AnimationClip[], kicker: Kicker): PenaltyClips {
  const selectClip = (clipName: string, fileClipName: string): [string, AnimationClip] => {
    const clip = animations.find(({ name }) => name === fileClipName);
    if (!clip) throw new Error(`There is no animation "${fileClipName}"`);
    return [clipName, clip];
  };
  const kickerSteps = [KICKER_WAIT, ...PENALTY_KICK_TYPES.flatMap((kickType) => kickType.kickerSteps)];
  const goalkeeperSteps = [GOALKEEPER_WAIT, ...PENALTY_KICK_TYPES.flatMap((kickType) => Object.values(kickType.goalkeeperSteps).flat())];
  return new Map([
    ...kickerSteps.map(({ clipName }) => selectClip(clipName, getKickerClipName(clipName, kicker))),
    ...goalkeeperSteps.map(({ clipName }) => selectClip(clipName, clipName)),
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

function readPoint(clip: AnimationClip, key: string): FieldPoint {
  const point: unknown = clip.userData[key];
  if (!Array.isArray(point) || point.length !== 3) throw new Error(`The animation "${clip.name}" has no "${key}"`);
  const [x, y, z] = point as number[];
  return { x, y, z };
}

function getKickMoments({ kickerSteps, goalkeeperSteps }: PenaltyKickType, clips: PenaltyClips): KickMoments {
  const savePlace = readPoint(getClip(clips, goalkeeperSteps.saved[0].clipName), "ballTouchPlace");
  return {
    contactSeconds: readSeconds(getClip(clips, kickerSteps[0].clipName), "ballContactSeconds"),
    savePlace: { ...savePlace, z: GOALKEEPER_Z + savePlace.z },
  };
}

/** What the clips say about each kick type, by its id. */
export function getAllKickMoments(clips: PenaltyClips): Record<string, KickMoments> {
  return Object.fromEntries(PENALTY_KICK_TYPES.map((kickType) => [kickType.id, getKickMoments(kickType, clips)]));
}

/** Where the kicker's group stands, turned to the goal, so that his foot meets the ball on its spot. The clips move him from there. */
export function getKickerPlace({ kickTypeId }: PenaltySequence, clips: PenaltyClips): FieldPoint {
  const { kickerSteps } = kickTypeId === null ? PENALTY_KICK_TYPES[0] : getPenaltyKickType(kickTypeId);
  const ballPlace = readPoint(getClip(clips, kickerSteps[0].clipName), "ballPlace");
  return { x: BALL_SPOT.x + ballPlace.x, y: BALL_SPOT.y - ballPlace.y, z: BALL_SPOT.z + ballPlace.z };
}

/** The ball between the gloves, in the space of the left hand, or null when this clip never holds it. */
export function getHeldBallInLeftHand(clip: AnimationClip): FieldPoint | null {
  return "heldBallInLeftHand" in clip.userData ? readPoint(clip, "heldBallInLeftHand") : null;
}

export type ClipPose = { clip: AnimationClip; seconds: number; weight: number };

/**
 * What a character shows at a moment: one clip, or two while one turns into the next. It only depends on the time of the
 * sequence, so the foot and the gloves always meet the ball, also after slow frames.
 */
function getClipPoses(waitStep: ClipStep, steps: readonly ClipStep[], clips: PenaltyClips, waitingSeconds: number, seconds: number): ClipPose[] {
  let poses = [getStepPose(waitStep, clips, waitingSeconds)];
  let stepSeconds = seconds;
  for (const step of steps) {
    if (stepSeconds < 0) break;
    const pose = getStepPose(step, clips, stepSeconds);
    const weight = step.fadeSeconds === 0 ? 1 : clamp01(stepSeconds / step.fadeSeconds);
    const previousPose = poses[poses.length - 1];
    poses = weight === 1 ? [pose] : [{ ...previousPose, weight: 1 - weight }, { ...pose, weight }];
    stepSeconds -= pose.clip.duration;
  }
  return poses;
}

function getStepPose({ clipName, isLoop }: ClipStep, clips: PenaltyClips, seconds: number): ClipPose {
  const clip = getClip(clips, clipName);
  return { clip, seconds: isLoop ? seconds % clip.duration : Math.min(seconds, clip.duration), weight: 1 };
}

export function getKickerPoses(sequence: PenaltySequence, clips: PenaltyClips, waitingSeconds: number): ClipPose[] {
  const steps = sequence.kickTypeId === null ? [] : getPenaltyKickType(sequence.kickTypeId).kickerSteps;
  return getClipPoses(KICKER_WAIT, steps, clips, waitingSeconds, getSecondsSincePhase(sequence, "kick"));
}

/** He starts so that his gloves get to their place together with the ball, which is when "flight" ends. */
export function getGoalkeeperPoses(sequence: PenaltySequence, clips: PenaltyClips, waitingSeconds: number): ClipPose[] {
  const { kickTypeId, outcome } = sequence;
  if (kickTypeId === null || outcome === null) return getClipPoses(GOALKEEPER_WAIT, [], clips, waitingSeconds, -Infinity);
  const steps = getPenaltyKickType(kickTypeId).goalkeeperSteps[outcome];
  const touchSeconds = readSeconds(getClip(clips, steps[0].clipName), "ballTouchSeconds");
  return getClipPoses(GOALKEEPER_WAIT, steps, clips, waitingSeconds, getSecondsSincePhase(sequence, "reaction") + touchSeconds);
}
