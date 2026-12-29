import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import * as THREE from "three";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

import type { Avatar3dBuild, Avatar3dFoot } from "../avatar3d/avatar3dConfig.ts";
import { getBallState, getBounceHeight, getNetHit, NET_BULGE_DEPTH } from "./ballMotion.ts";
import { fillClipUserData, getAllKickMoments, getGoalkeeperPoses, getGoalkeeperTurnAngle, getKickerClipName, getKickerPlace, getKickerPoses, selectPenaltyClips, type ClipPose, type Kicker } from "./penaltyClips.ts";
import { BALL_RADIUS, BALL_SPOT, GOAL_DEPTH_AT_GRASS, GOAL_HALF_WIDTH, GOAL_HEIGHT, GOAL_LINE_Z, GOALKEEPER_Z, getNetDepth } from "./penaltyField.ts";
import { getPenaltyFraming, getPenaltyPixelRatio } from "./penaltyFraming.ts";
import { getPenaltyKickType, PENALTY_KICK_TYPES } from "./penaltyKickTypes.ts";
import { startPenaltyResultDeadline } from "./penaltyResultDeadline.ts";
import {
  advancePenaltySequence,
  canClosePenalty,
  getPhaseDuration,
  getSecondsSincePhase,
  INITIAL_PENALTY_SEQUENCE,
  LONGEST_FRAME_SECONDS,
  PENALTY_PHASE_SECONDS,
  TIMED_PENALTY_PHASES,
  type PenaltyOutcome,
  type PenaltyPhase,
  type PenaltySequence,
  type PenaltySequenceEvent,
} from "./penaltySequence.ts";
import { moveHeldBall, poseCharacter, type HeldBall } from "./scene/characterPose.ts";
import { createGeometryCopier } from "./scene/geometryCopies.ts";

const OUTCOMES: PenaltyOutcome[] = ["goal", "saved", "missed"];
const BUILDS: Avatar3dBuild[] = ["lean", "medium", "fat"];
const FEET: Avatar3dFoot[] = ["right", "left"];
const KICKERS: Kicker[] = FEET.flatMap((dominantFoot) => BUILDS.map((build) => ({ build, dominantFoot })));
const DEFAULT_KICKER: Kicker = { build: "medium", dominantFoot: "right" };

function readPublicFile(path: string): Buffer {
  return readFileSync(new URL(`../../public/${path}`, import.meta.url));
}

/** The clips of the game, with their real times and places. */
async function loadPenaltyAnimations() {
  const file = new Uint8Array(readPublicFile("penalty/penalty-animations.glb"));
  return new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(file.buffer, "");
}

/** Only the names: the pictures of the avatar cannot be read outside of a browser. */
function readAvatarClips(): THREE.AnimationClip[] {
  const file = readPublicFile("avatar/avatar.glb");
  const { animations } = JSON.parse(file.toString("utf8", 20, 20 + file.readUInt32LE(12))) as { animations: { name: string }[] };
  return animations.map(({ name }) => new THREE.AnimationClip(name, 4, []));
}

const { animations: penaltyAnimations, parser, scene: skeleton } = await loadPenaltyAnimations();
// The loader of drei leaves it empty, unlike this one.
for (const clip of penaltyAnimations) clip.userData = {};
fillClipUserData(penaltyAnimations, parser.json);
const ANIMATIONS = [...readAvatarClips(), ...penaltyAnimations];
const CLIPS = selectPenaltyClips(ANIMATIONS, DEFAULT_KICKER);
const SCENE_READY: PenaltySequenceEvent = { type: "sceneReady", kickMoments: getAllKickMoments(CLIPS) };

function play(events: PenaltySequenceEvent[], start: PenaltySequence = INITIAL_PENALTY_SEQUENCE): PenaltySequence {
  return events.reduce(advancePenaltySequence, start);
}

function startKick(kickTypeId: string, outcome: PenaltyOutcome): PenaltySequence {
  return play([SCENE_READY, { type: "kickChosen", kickTypeId }, { type: "resultReceived", outcome }]);
}

function getStartOf(phase: (typeof TIMED_PENALTY_PHASES)[number]): number {
  return TIMED_PENALTY_PHASES
    .slice(0, TIMED_PENALTY_PHASES.indexOf(phase))
    .reduce((total, earlier) => total + getPhaseDuration(startKick("left", "goal"), earlier), 0);
}

function wait(sequence: PenaltySequence, seconds: number): PenaltySequence {
  return advancePenaltySequence(sequence, { type: "timePassed", seconds });
}

const TOTAL_SECONDS = getStartOf("closing") + PENALTY_PHASE_SECONDS.closing;

/** "clip@seconds*weight", with the first clip first. */
function describe(poses: ClipPose[]): string {
  return poses.map(({ clip, seconds, weight }) => `${clip.name}@${seconds.toFixed(2)}*${weight.toFixed(2)}`).join(" ");
}

const goalkeeper = new THREE.Group().add(skeleton);
goalkeeper.position.z = GOALKEEPER_Z;
const goalkeeperMixer = new THREE.AnimationMixer(goalkeeper);
const heldBall: HeldBall = { position: new THREE.Vector3(), rotation: new THREE.Quaternion() };

/** Moves the real skeleton, like the scene does, and returns the place of the drawn ball. */
function drawGoalkeeperAndBall(sequence: PenaltySequence): THREE.Vector3 {
  const poses = getGoalkeeperPoses(sequence, CLIPS, 0);
  poseCharacter(goalkeeperMixer, poses);
  moveHeldBall(heldBall, goalkeeper, poses[poses.length - 1].clip);
  goalkeeper.updateMatrixWorld();
  const { position, isHeld } = getBallState(sequence);
  return isHeld ? heldBall.position.clone() : new THREE.Vector3(position.x, position.y, position.z);
}

function getDistanceToHand(ball: THREE.Vector3, side: "left" | "right"): number {
  const hand = goalkeeper.getObjectByName(`hand_${side}`);
  assert.ok(hand);
  return hand.getWorldPosition(new THREE.Vector3()).distanceTo(ball);
}

test("kick types: three different entries, all with a target inside the goal and a miss outside it", () => {
  assert.deepEqual(PENALTY_KICK_TYPES.map(({ id }) => id), ["left", "center", "right"]);
  assert.deepEqual(PENALTY_KICK_TYPES.map(({ label }) => label), ["Esquerda", "Meio", "Direita"]);
  for (const { target, missedTarget } of PENALTY_KICK_TYPES) {
    assert.ok(Math.abs(target.x) < GOAL_HALF_WIDTH - BALL_RADIUS);
    assert.ok(target.y > BALL_RADIUS && target.y < GOAL_HEIGHT - BALL_RADIUS);
    assert.ok(Math.abs(missedTarget.x) >= GOAL_HALF_WIDTH || missedTarget.y > GOAL_HEIGHT + BALL_RADIUS);
  }
});

test("kick types: the goalkeeper has different animations for a save and for a goal", () => {
  for (const { goalkeeperSteps } of PENALTY_KICK_TYPES) assert.notEqual(goalkeeperSteps.saved[0].clipName, goalkeeperSteps.goal[0].clipName);
});

test("kick types: an unknown id is an error", () => {
  assert.equal(getPenaltyKickType("left").target.x < 0, true);
  assert.throws(() => getPenaltyKickType("backheel"), /backheel/);
});

test("sequence: the timed phases last about five seconds", () => {
  assert.ok(Math.abs(TOTAL_SECONDS - 5) <= 0.25, `lasts ${TOTAL_SECONDS} seconds`);
});

test("sequence: goes through every phase in order and finishes", () => {
  const phases: PenaltyPhase[] = [];
  let sequence = INITIAL_PENALTY_SEQUENCE;
  const note = () => {
    if (phases.at(-1) !== sequence.phase) phases.push(sequence.phase);
  };
  note();
  sequence = play([SCENE_READY], sequence);
  note();
  sequence = play([{ type: "kickChosen", kickTypeId: "left" }, { type: "resultReceived", outcome: "goal" }], sequence);
  let frames = 0;
  while (!sequence.isFinished) {
    note();
    sequence = wait(sequence, 1 / 60);
    frames += 1;
  }
  assert.deepEqual(phases, ["idle", "choosing", "kick", "flight", "reaction", "result", "closing"]);
  assert.ok(Math.abs(frames / 60 - TOTAL_SECONDS) < 0.05);
});

test("sequence: waits for the scene, for the choice and for the result", () => {
  assert.equal(wait(INITIAL_PENALTY_SEQUENCE, 60).phase, "idle");
  const choosing = play([SCENE_READY]);
  assert.equal(wait(choosing, 60).phase, "choosing");
  assert.equal(wait(play([{ type: "kickChosen", kickTypeId: "left" }], choosing), 1).phase, "choosing");
});

test("sequence: choosing locks the input", () => {
  const chosen = play([SCENE_READY, { type: "kickChosen", kickTypeId: "left" }]);
  assert.equal(play([{ type: "kickChosen", kickTypeId: "right" }], chosen).kickTypeId, "left");
  assert.equal(play([{ type: "kickChosen", kickTypeId: "right" }], startKick("left", "goal")).kickTypeId, "left");
});

test("sequence: ignores events out of their phase", () => {
  assert.equal(play([{ type: "kickChosen", kickTypeId: "left" }]), INITIAL_PENALTY_SEQUENCE);
  assert.equal(play([{ type: "resultReceived", outcome: "goal" }]), INITIAL_PENALTY_SEQUENCE);
  const running = startKick("left", "goal");
  assert.equal(play([{ type: "resultReceived", outcome: "saved" }], running), running);
  assert.equal(play([SCENE_READY], running), running);
});

test("sequence: a long frame does not lose time", () => {
  const sequence = wait(startKick("center", "saved"), getStartOf("reaction") + 0.1);
  assert.equal(sequence.phase, "reaction");
  assert.ok(Math.abs(sequence.phaseSeconds - 0.1) < 1e-9);
  assert.equal(wait(startKick("center", "saved"), 100).isFinished, true);
});

test("sequence: can be closed until the player chooses", () => {
  for (const events of [[], [SCENE_READY]] as PenaltySequenceEvent[][]) {
    const open = play(events);
    assert.equal(canClosePenalty(open), true);
    const closing = play([{ type: "closeRequested" }], open);
    assert.equal(closing.phase, "closing");
    assert.equal(wait(closing, PENALTY_PHASE_SECONDS.closing).isFinished, true);
  }
});

test("sequence: choosing commits the kick, so it cannot be closed while it waits or during the kick", () => {
  const waiting = play([SCENE_READY, { type: "kickChosen", kickTypeId: "left" }]);
  assert.equal(canClosePenalty(waiting), false);
  assert.equal(play([{ type: "closeRequested" }], waiting), waiting);
  for (const phase of TIMED_PENALTY_PHASES) {
    const kicking = wait(startKick("left", "goal"), getStartOf(phase) + 0.01);
    assert.equal(kicking.phase, phase);
    assert.equal(canClosePenalty(kicking), false);
    assert.equal(play([{ type: "closeRequested" }], kicking), kicking);
  }
});

test("sequence: fails when the result takes too long, and ignores it when it finally arrives", () => {
  const waiting = play([SCENE_READY, { type: "kickChosen", kickTypeId: "left" }]);
  const failed = play([{ type: "resultTimedOut" }], waiting);
  assert.equal(failed.phase, "failed");
  assert.equal(play([{ type: "resultReceived", outcome: "goal" }], failed), failed);
});

test("sequence: the time of the animations never decides that the result is late", () => {
  const waiting = play([SCENE_READY, { type: "kickChosen", kickTypeId: "left" }]);
  assert.equal(wait(waiting, 3600).phase, "choosing");
});

test("result deadline: expires once, after eight real seconds", ({ mock }) => {
  mock.timers.enable({ apis: ["setTimeout", "Date"] });
  const onTimeout = mock.fn();
  const deadline = startPenaltyResultDeadline(onTimeout);
  mock.timers.tick(7999);
  deadline.check();
  assert.equal(onTimeout.mock.callCount(), 0);
  mock.timers.tick(1);
  assert.equal(onTimeout.mock.callCount(), 1);
  deadline.check();
  mock.timers.tick(60_000);
  assert.equal(onTimeout.mock.callCount(), 1);
});

test("result deadline: never expires after it was cancelled", ({ mock }) => {
  mock.timers.enable({ apis: ["setTimeout", "Date"] });
  const onTimeout = mock.fn();
  const deadline = startPenaltyResultDeadline(onTimeout);
  mock.timers.tick(7000);
  deadline.cancel();
  mock.timers.tick(60_000);
  deadline.check();
  assert.equal(onTimeout.mock.callCount(), 0);
});

test("result deadline: expires in the first frame when the timer was asleep", ({ mock }) => {
  // Only the date is under control here, so the timer never gets to fire: like in a phone that was locked.
  mock.timers.enable({ apis: ["Date"] });
  const onTimeout = mock.fn();
  const deadline = startPenaltyResultDeadline(onTimeout);
  mock.timers.setTime(Date.now() + 30_000);
  deadline.check();
  assert.equal(onTimeout.mock.callCount(), 1);
});

test("result deadline: slow frames do not delay the failure", ({ mock }) => {
  mock.timers.enable({ apis: ["setTimeout", "Date"] });
  for (const framesPerSecond of [60, 10, 4, 1]) {
    let sequence = play([SCENE_READY, { type: "kickChosen", kickTypeId: "left" }]);
    let failedAt: number | null = null;
    const start = Date.now();
    const deadline = startPenaltyResultDeadline(() => {
      sequence = play([{ type: "resultTimedOut" }], sequence);
      failedAt = Date.now() - start;
    });
    const frameMilliseconds = Math.round(1000 / framesPerSecond);
    for (let frame = 0; frame < framesPerSecond * 10; frame += 1) {
      mock.timers.tick(frameMilliseconds);
      sequence = wait(sequence, Math.min(LONGEST_FRAME_SECONDS, frameMilliseconds / 1000));
      deadline.check();
    }
    assert.equal(sequence.phase, "failed");
    assert.ok(failedAt !== null && failedAt >= 8000 && failedAt < 8020, `${framesPerSecond} fps: ${failedAt} ms`);
  }
});

test("sequence: a failed request stops the kick until the player closes it", () => {
  const failed = play([SCENE_READY, { type: "kickChosen", kickTypeId: "left" }, { type: "resultFailed" }]);
  assert.equal(failed.phase, "failed");
  assert.equal(wait(failed, 60).phase, "failed");
  assert.equal(play([{ type: "resultReceived", outcome: "goal" }], failed), failed);
  assert.deepEqual(getBallState(failed).position, BALL_SPOT);
  assert.equal(describe(getKickerPoses(failed, CLIPS, 1)), "idle@1.00*1.00");
  assert.equal(describe(getGoalkeeperPoses(failed, CLIPS, 1)), "keeper_wait@1.00*1.00");
  assert.equal(canClosePenalty(failed), true);
  const closing = play([{ type: "closeRequested" }], failed);
  assert.equal(closing.phase, "closing");
  assert.equal(wait(closing, PENALTY_PHASE_SECONDS.closing).isFinished, true);
});

test("sequence: a scene that cannot be loaded only leaves the way out", () => {
  const failed = play([{ type: "sceneFailed" }]);
  assert.equal(failed.phase, "failed");
  assert.equal(play([SCENE_READY, { type: "kickChosen", kickTypeId: "left" }], failed), failed);
  assert.equal(play([{ type: "closeRequested" }], failed).phase, "closing");
  const choosing = play([SCENE_READY]);
  assert.equal(play([{ type: "sceneFailed" }], choosing), choosing);
});

test("sequence: a failure only counts while the result is pending", () => {
  const choosing = play([SCENE_READY]);
  const running = startKick("left", "goal");
  for (const type of ["resultFailed", "resultTimedOut"] as const) {
    for (const sequence of [INITIAL_PENALTY_SEQUENCE, choosing, running]) assert.equal(play([{ type }], sequence), sequence);
  }
});

test("sequence: seconds since a phase are negative before it and keep counting after it", () => {
  const sequence = wait(startKick("left", "goal"), getStartOf("flight") + 0.2);
  assert.ok(Math.abs(getSecondsSincePhase(sequence, "flight") - 0.2) < 1e-9);
  assert.ok(Math.abs(getSecondsSincePhase(sequence, "kick") - 0.2 - 1.2) < 1e-9);
  assert.ok(getSecondsSincePhase(sequence, "reaction") < 0);
  assert.equal(getSecondsSincePhase(INITIAL_PENALTY_SEQUENCE, "kick"), -Infinity);
});

test("ball: stays on the spot until the foot meets it", () => {
  assert.deepEqual(getBallState(INITIAL_PENALTY_SEQUENCE).position, BALL_SPOT);
  assert.deepEqual(getBallState(wait(startKick("left", "goal"), getStartOf("flight") - 0.01)).position, BALL_SPOT);
});

test("ball: moves without jumps in every direction with every result", () => {
  for (const { id } of PENALTY_KICK_TYPES) {
    for (const outcome of OUTCOMES) {
      let sequence = startKick(id, outcome);
      let previous = drawGoalkeeperAndBall(sequence);
      while (!sequence.isFinished) {
        sequence = wait(sequence, 1 / 120);
        const position = drawGoalkeeperAndBall(sequence);
        const distance = position.distanceTo(previous);
        assert.ok(distance < 0.3, `${id} ${outcome}: ${distance} m in one frame of ${sequence.phase}`);
        assert.ok(position.y >= BALL_RADIUS - 1e-9, `${id} ${outcome}: under the grass`);
        previous = position;
      }
    }
  }
});

test("goal: the ball ends in the net on the chosen side and the goalkeeper is far from it", () => {
  for (const { id, target } of PENALTY_KICK_TYPES) {
    const atLine = wait(startKick(id, "goal"), getStartOf("reaction"));
    const ball = getBallState(atLine).position;
    assert.ok(Math.hypot(ball.x - target.x, ball.y - target.y, ball.z - GOAL_LINE_Z) < 0.01);
    const end = getBallState(wait(startKick(id, "goal"), getStartOf("closing"))).position;
    assert.ok(end.z < GOAL_LINE_Z && end.z > GOAL_LINE_Z - getNetDepth(end.y) + BALL_RADIUS && Math.abs(end.x) < GOAL_HALF_WIDTH);
  }
});

test("goal: the net moves where the ball hits it and settles, and the ball never leaves it", () => {
  const morphNames: Record<string, string> = { left: "net_hit_left", center: "net_hit_center", right: "net_hit_right" };
  for (const { id } of PENALTY_KICK_TYPES) {
    let sequence = startKick(id, "goal");
    let strongest = 0;
    while (sequence.phase !== "closing") {
      sequence = wait(sequence, 1 / 120);
      const ball = getBallState(sequence);
      const hit = getNetHit(ball);
      if (hit) assert.equal(hit.morphName, morphNames[id]);
      strongest = Math.max(strongest, hit?.strength ?? 0);
      const deepest = getNetDepth(ball.position.y) + NET_BULGE_DEPTH * (hit?.strength ?? 0);
      assert.ok(GOAL_LINE_Z - ball.position.z + BALL_RADIUS <= deepest + 0.02, `${id}: through the net`);
    }
    assert.ok(strongest > 0.6);
    assert.ok((getNetHit(getBallState(sequence))?.strength ?? 1) < 0.01);
  }
  assert.equal(getNetHit(getBallState(wait(startKick("left", "saved"), getStartOf("result")))), null);
});

test("goal and missed: the ball never goes through the goalkeeper", () => {
  for (const { id } of PENALTY_KICK_TYPES) {
    for (const outcome of ["goal", "missed"] as const) {
      let sequence = startKick(id, outcome);
      let closest = Infinity;
      while (sequence.phase !== "closing") {
        sequence = wait(sequence, 1 / 120);
        const ball = drawGoalkeeperAndBall(sequence);
        goalkeeper.traverse((bone) => {
          if (bone instanceof THREE.Bone) closest = Math.min(closest, bone.getWorldPosition(new THREE.Vector3()).distanceTo(ball));
        });
      }
      assert.ok(closest > 0.35, `${id} ${outcome}: ${closest} m from a bone`);
    }
  }
});

test("saved: the ball reaches both gloves when they close and stays in them", () => {
  for (const { id, target } of PENALTY_KICK_TYPES) {
    const caught = wait(startKick(id, "saved"), getStartOf("reaction"));
    const { position } = getBallState(caught);
    assert.ok(Math.hypot(position.x - target.x, position.y - target.y) < 0.02, id);
    drawGoalkeeperAndBall(caught);
    assert.ok(heldBall.position.distanceTo(position) < 0.001, `${id}: ${heldBall.position.distanceTo(position)} m from the gloves`);
    const distanceInHand = getDistanceToHand(heldBall.position, "left");
    for (let sequence = wait(caught, 0.001); !sequence.isFinished; sequence = wait(sequence, 1 / 60)) {
      const ball = drawGoalkeeperAndBall(sequence);
      assert.equal(getBallState(sequence).isHeld, true);
      for (const side of ["left", "right"] as const) assert.ok(Math.abs(getDistanceToHand(ball, side) - distanceInHand) < 0.01, `${id} ${side}`);
      assert.ok(ball.z > GOAL_LINE_Z);
    }
  }
});

test("missed: the ball never enters the goal", () => {
  for (const { id } of PENALTY_KICK_TYPES) {
    let sequence = startKick(id, "missed");
    while (!sequence.isFinished) {
      sequence = wait(sequence, 1 / 60);
      const { x, y, z } = getBallState(sequence).position;
      const isInside = z < GOAL_LINE_Z && z > GOAL_LINE_Z - GOAL_DEPTH_AT_GRASS && Math.abs(x) < GOAL_HALF_WIDTH && y < GOAL_HEIGHT;
      assert.equal(isInside, false, id);
    }
  }
});

test("ball: bounces lower and lower until it rests on the grass", () => {
  assert.equal(getBounceHeight(2, 0, 0), 2);
  assert.ok(getBounceHeight(2, 0, 0.3) < 2);
  assert.equal(getBounceHeight(2, 0, 30), BALL_RADIUS);
});

test("clips: the kicker has his own for each foot, build and direction", () => {
  const names = (kicker: Kicker) => (["idle", "penalty_kick_left", "penalty_kick_center", "penalty_kick_right", "kicker_watch"] as const)
    .map((clipName) => getKickerClipName(clipName, kicker));
  const rightFooted = ["idle", "penalty_kick_left", "penalty_kick_center", "penalty_kick_right", "kicker_watch"];
  const leftFooted = [
    "kicker_idle_left_footed",
    "penalty_kick_left_footed_left",
    "penalty_kick_left_footed_center",
    "penalty_kick_left_footed_right",
    "kicker_watch_left_footed",
  ];
  assert.deepEqual(names({ dominantFoot: "right", build: "medium" }), rightFooted);
  assert.deepEqual(names({ dominantFoot: "right", build: "lean" }), rightFooted.map((name) => `${name}_lean`));
  assert.deepEqual(names({ dominantFoot: "right", build: "fat" }), rightFooted.map((name) => `${name}_fat`));
  assert.deepEqual(names({ dominantFoot: "left", build: "medium" }), leftFooted);
  assert.deepEqual(names({ dominantFoot: "left", build: "lean" }), leftFooted.map((name) => `${name}_lean`));
  assert.deepEqual(names({ dominantFoot: "left", build: "fat" }), leftFooted.map((name) => `${name}_fat`));
});

test("clips: the kicker waits, kicks and watches with the ones of his foot and build, and the goalkeeper has one version", () => {
  for (const kicker of KICKERS) {
    const clips = selectPenaltyClips(ANIMATIONS, kicker);
    const suffix = { lean: "_lean", medium: "", fat: "_fat" }[kicker.build];
    const foot = { right: "", left: "_left_footed" }[kicker.dominantFoot];
    const waitClipName = { right: "idle", left: "kicker_idle_left_footed" }[kicker.dominantFoot];
    for (const id of ["left", "center", "right"]) {
      const start = startKick(id, "saved");
      assert.equal(describe(getKickerPoses(wait(start, 1), clips, 0)), `penalty_kick${foot}_${id}${suffix}@1.00*1.00`);
      assert.equal(describe(getKickerPoses(wait(start, 3), clips, 0)), `kicker_watch${foot}${suffix}@0.80*1.00`);
    }
    assert.equal(describe(getKickerPoses(INITIAL_PENALTY_SEQUENCE, clips, 0.5)), `${waitClipName}${suffix}@0.50*1.00`);
    assert.equal(describe(getGoalkeeperPoses(INITIAL_PENALTY_SEQUENCE, clips, 0.5)), "keeper_wait@0.50*1.00");
  }
});

test("clips: the goalkeeper plays the ones of the direction and of the outcome", () => {
  const names = (id: string, outcome: PenaltyOutcome) => [getStartOf("reaction"), getStartOf("closing")]
    .map((seconds) => getGoalkeeperPoses(wait(startKick(id, outcome), seconds), CLIPS, 0).map(({ clip }) => clip.name).join());
  assert.deepEqual(names("left", "saved"), ["keeper_dive_left", "keeper_save_pose_left"]);
  assert.deepEqual(names("center", "saved"), ["keeper_jump_center", "keeper_save_pose"]);
  assert.deepEqual(names("right", "saved"), ["keeper_dive_right", "keeper_save_pose_right"]);
  assert.deepEqual(names("left", "goal"), ["keeper_dive_right", "keeper_beaten_right"]);
  assert.deepEqual(names("center", "goal"), ["keeper_dive_right", "keeper_beaten_right"]);
  assert.deepEqual(names("right", "goal"), ["keeper_dive_left", "keeper_beaten_left"]);
  assert.deepEqual(names("left", "missed"), ["keeper_dive_left", "keeper_dive_left"]);
  assert.deepEqual(names("center", "missed"), ["keeper_jump_center", "keeper_wait"]);
  assert.deepEqual(names("right", "missed"), ["keeper_dive_right", "keeper_dive_right"]);
});

test("clips: the goalkeeper of the penalty never turns, guesses a side in the middle nor starts later", () => {
  for (const { id, goalkeeperSteps } of PENALTY_KICK_TYPES) {
    for (const outcome of OUTCOMES) {
      for (const step of goalkeeperSteps[outcome]) assert.ok(step.delaySeconds === undefined && step.thereAndBack === undefined);
      for (let seconds = 0; seconds < 5; seconds += 0.1) {
        const sequence = wait(startKick(id, outcome), seconds);
        assert.equal(getGoalkeeperTurnAngle(sequence, CLIPS, BALL_SPOT), 0);
        assert.deepEqual(getGoalkeeperPoses(sequence, CLIPS, 0, "left"), getGoalkeeperPoses(sequence, CLIPS, 0, "right"));
      }
    }
  }
});

test("clips: a missing one of this kicker is an error before the kick, and never replaced by one of the other foot", () => {
  const selectWithout = (missingName: string, kicker: Kicker) => selectPenaltyClips(ANIMATIONS.filter(({ name }) => name !== missingName), kicker);
  assert.throws(() => selectWithout("keeper_wait", DEFAULT_KICKER), /keeper_wait/);
  assert.throws(() => selectWithout("penalty_kick_right_fat", { build: "fat", dominantFoot: "right" }), /penalty_kick_right_fat/);
  for (const clipName of ["kicker_idle_left_footed_lean", "penalty_kick_left_footed_right_lean", "kicker_watch_left_footed_lean"]) {
    assert.throws(() => selectWithout(clipName, { build: "lean", dominantFoot: "left" }), new RegExp(clipName));
    assert.doesNotThrow(() => selectWithout(clipName, { build: "lean", dominantFoot: "right" }));
  }
});

test("contact: the ball leaves at the moment the clip of the kick says, with every foot, build and direction", () => {
  for (const kicker of KICKERS) {
    const clips = selectPenaltyClips(ANIMATIONS, kicker);
    const kickMoments = getAllKickMoments(clips);
    for (const { id } of PENALTY_KICK_TYPES) {
      const start = play([{ type: "kickChosen", kickTypeId: id }, { type: "resultReceived", outcome: "goal" }], play([{ type: "sceneReady", kickMoments }]));
      const [{ clip }] = getKickerPoses(wait(start, 1), clips, 0);
      const contactSeconds = clip.userData.ballContactSeconds as number;
      assert.equal(contactSeconds, 1.2);
      const contact = wait(start, contactSeconds);
      assert.equal(contact.phase, "flight");
      assert.deepEqual(getBallState(contact).position, BALL_SPOT);
      assert.ok(Math.abs(getKickerPoses(contact, clips, 0)[0].seconds - contactSeconds) < 1e-9);
      assert.ok(getBallState(wait(contact, 1 / 60)).position.z < -0.2);
      // The place of the kicker puts the ball of the clip exactly on the spot. His group looks at the goal.
      const place = getKickerPlace(start, clips);
      const [x, y, z] = clip.userData.ballPlace as number[];
      assert.ok(Math.hypot(place.x - x - BALL_SPOT.x, place.y + y - BALL_SPOT.y, place.z - z - BALL_SPOT.z) < 1e-9);
    }
  }
});

test("contact: follows the file and not a fixed time", () => {
  const animations = ANIMATIONS.map((clip) => {
    if (clip.name !== "penalty_kick_left") return clip;
    const slowerKick = clip.clone();
    slowerKick.userData = { ...clip.userData, ballContactSeconds: 1.5 };
    return slowerKick;
  });
  const kickMoments = getAllKickMoments(selectPenaltyClips(animations, DEFAULT_KICKER));
  const start = play([{ type: "kickChosen", kickTypeId: "left" }, { type: "resultReceived", outcome: "goal" }], play([{ type: "sceneReady", kickMoments }]));
  assert.deepEqual(getBallState(wait(start, 1.49)).position, BALL_SPOT);
  assert.ok(getBallState(wait(start, 1.52)).position.z < -0.2);
});

test("clips: one turns into the next in the seconds of the kick type, and the weights always add up to 1", () => {
  const start = startKick("left", "saved");
  assert.equal(describe(getKickerPoses(wait(start, 0.05), CLIPS, 2)), "idle@2.00*0.75 penalty_kick_left@0.05*0.25");
  assert.equal(describe(getKickerPoses(wait(start, 2.3), CLIPS, 0)), "penalty_kick_left@2.20*0.50 kicker_watch@0.10*0.50");
  // 0.6 s before the ball arrives.
  assert.equal(describe(getGoalkeeperPoses(wait(start, 1.24), CLIPS, 0.4)), "keeper_wait@0.40*1.00");
  assert.equal(describe(getGoalkeeperPoses(wait(start, 1.31), CLIPS, 0.4)), "keeper_wait@0.40*0.50 keeper_dive_left@0.06*0.50");
  assert.equal(describe(getGoalkeeperPoses(wait(start, getStartOf("reaction")), CLIPS, 0)), "keeper_dive_left@0.60*1.00");
  // Its last pose stays.
  assert.equal(describe(getGoalkeeperPoses(wait(start, getStartOf("closing")), CLIPS, 0)), "keeper_save_pose_left@1.20*1.00");
});

const SCREEN_ASPECTS = [360 / 800, 390 / 844, 768 / 1024, 1, 1440 / 900, 844 / 390];

test("framing: the whole goal fits in the width of phones, tablets and desktops, with both feet", () => {
  for (const dominantFoot of FEET) {
    for (const aspect of SCREEN_ASPECTS) {
      const { position, target, fieldOfView } = getPenaltyFraming(aspect, dominantFoot);
      const viewAngle = Math.atan2(target.x - position.x, position.z - target.z);
      const halfWidthAngle = Math.atan(Math.tan((fieldOfView * Math.PI) / 360) * aspect);
      for (const side of [-1, 1]) {
        const postAngle = Math.atan2(side * GOAL_HALF_WIDTH - position.x, position.z - GOAL_LINE_Z) - viewAngle;
        assert.ok(Math.abs(postAngle) < halfWidthAngle, `${dominantFoot} foot, aspect ${aspect}`);
      }
    }
  }
});

test("framing: the camera stands to the right of a right-footed kicker and is the mirror of that for a left-footed one", () => {
  for (const aspect of SCREEN_ASPECTS) {
    const rightFooted = getPenaltyFraming(aspect, "right");
    const leftFooted = getPenaltyFraming(aspect, "left");
    assert.ok(rightFooted.position.x > 0 && rightFooted.target.x > 0);
    assert.deepEqual(leftFooted.position, { ...rightFooted.position, x: -rightFooted.position.x });
    assert.deepEqual(leftFooted.target, { ...rightFooted.target, x: -rightFooted.target.x });
    assert.ok(Math.abs(leftFooted.fieldOfView - rightFooted.fieldOfView) < 1e-9);
  }
});

test("pixel ratio: is limited by the quality and by the size of the screen", () => {
  assert.equal(getPenaltyPixelRatio(390, 844, 3, false), 2);
  assert.equal(getPenaltyPixelRatio(390, 844, 3, true), 1.5);
  assert.equal(getPenaltyPixelRatio(390, 844, 1, false), 1);
  assert.ok(getPenaltyPixelRatio(2560, 1440, 2, false) < 1.1);
});

test("a copied geometry has its own objects over the same arrays", () => {
  const position = new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), 3);
  const color = new THREE.BufferAttribute(new Uint8Array(12), 4, true);
  const interleaved = new THREE.InterleavedBuffer(new Float32Array(15), 5);
  const source = new THREE.BufferGeometry();
  source.setIndex(new THREE.BufferAttribute(new Uint16Array([0, 1, 2]), 1));
  source.setAttribute("position", position);
  source.setAttribute("color", color);
  source.setAttribute("normal", new THREE.InterleavedBufferAttribute(interleaved, 3, 0));
  source.setAttribute("uv", new THREE.InterleavedBufferAttribute(interleaved, 2, 3));
  source.morphAttributes.position = [new THREE.BufferAttribute(new Float32Array(9), 3)];
  source.morphTargetsRelative = true;
  const neighbor = new THREE.BufferGeometry().setAttribute("position", position);

  const copyGeometry = createGeometryCopier();
  const copy = copyGeometry(source);

  assert.ok(source.index && copy.index);
  assert.notEqual(copy.index, source.index);
  assert.equal(copy.index.array, source.index.array);
  assert.deepEqual(Object.keys(copy.attributes), Object.keys(source.attributes));
  for (const [name, attribute] of Object.entries(source.attributes)) {
    const copiedAttribute = copy.attributes[name];
    assert.notEqual(copiedAttribute, attribute, name);
    assert.equal(copiedAttribute.array, attribute.array, name);
    assert.equal(copiedAttribute.itemSize, attribute.itemSize, name);
    assert.equal(copiedAttribute.normalized, attribute.normalized, name);
    assert.equal(copiedAttribute.count, attribute.count, name);
  }

  // The GPU gets one buffer for all the attributes that are woven together, so they must keep having one in common.
  const { normal, uv } = copy.attributes;
  assert.ok(normal instanceof THREE.InterleavedBufferAttribute && uv instanceof THREE.InterleavedBufferAttribute);
  assert.notEqual(normal.data, interleaved);
  assert.equal(normal.data, uv.data);
  assert.equal(uv.offset, 3);

  assert.notEqual(copy.morphAttributes.position?.[0], source.morphAttributes.position[0]);
  assert.equal(copy.morphAttributes.position?.[0].array, source.morphAttributes.position[0].array);
  assert.equal(copy.morphTargetsRelative, true);
  assert.equal(copyGeometry(neighbor).attributes.position, copy.attributes.position);
});
