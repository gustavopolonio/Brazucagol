import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import * as THREE from "three";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";

import type { Avatar3dBuild, Avatar3dFoot } from "../avatar3d/avatar3dConfig.ts";
import { getBallState, getNetHit } from "./ballMotion.ts";
import { FARTHEST_FREE_KICK_DISTANCE, getNearestFreeKickDistance, LARGEST_FREE_KICK_ANGLE, type FreeKickPlace } from "./freeKickPlace.ts";
import { getThereAndBackClipSeconds, getThereAndBackDuration, pickGuessSide, type GuessSide } from "./goalkeeperGuess.ts";
import { moveKickStage, PENALTY_STAGE, readFreeKickStage, type KickStage } from "./kickStage.ts";
import {
  fillClipUserData,
  getAllKickMoments,
  getGoalkeeperPoses,
  getGoalkeeperTurnAngle,
  getKickerClipName,
  getKickerPlace,
  getKickerPoses,
  getWallPlayerPoses,
  selectPenaltyClips,
  type ClipPose,
  type Kicker,
  type PenaltyClips,
} from "./penaltyClips.ts";
import { getForcedFreeKickSide, getForcedPenaltyOutcome, isKickForcedReady } from "./penaltyDevelopmentOptions.ts";
import {
  BALL_RADIUS,
  BALL_SPOT,
  getGoalkeeperFacingAngle,
  getKickAngle,
  GOAL_DEPTH_AT_GRASS,
  GOAL_HALF_WIDTH,
  GOAL_HEIGHT,
  GOAL_LINE_Z,
  GOALKEEPER_Z,
  type FieldPoint,
} from "./penaltyField.ts";
import { getPenaltyFraming, PENALTY_FRAMING_PRESETS } from "./penaltyFraming.ts";
import { FREE_KICK_TYPES } from "./penaltyKickTypes.ts";
import {
  advancePenaltySequence,
  INITIAL_PENALTY_SEQUENCE,
  type PenaltyOutcome,
  type PenaltySequence,
  type PenaltySequenceEvent,
} from "./penaltySequence.ts";
import { moveHeldBall, poseCharacter, type HeldBall } from "./scene/characterPose.ts";

const OUTCOMES: PenaltyOutcome[] = ["goal", "saved", "missed"];
const BUILDS: Avatar3dBuild[] = ["lean", "medium", "fat"];
const FEET: Avatar3dFoot[] = ["right", "left"];
const KICKERS: Kicker[] = FEET.flatMap((dominantFoot) => BUILDS.map((build) => ({ build, dominantFoot })));
const GUESS_SIDES: GuessSide[] = ["left", "right"];
const CONTACT_SECONDS = 1.4;
const FLIGHT_SECONDS = 0.9;

function readPublicFile(path: string): Buffer {
  return readFileSync(new URL(`../../public/${path}`, import.meta.url));
}

async function loadAnimations(path: string): Promise<GLTF> {
  const model = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(new Uint8Array(readPublicFile(path)).buffer, "");
  // The loader of drei leaves it empty, unlike this one.
  for (const clip of model.animations) clip.userData = {};
  fillClipUserData(model.animations, model.parser.json);
  return model;
}

type GlbNode = { name: string; translation?: number[]; children?: number[]; extras?: Record<string, unknown> };

/** The nodes of the file without its picture, which cannot be read outside of a browser. */
function readFreeKickModel(): THREE.Object3D {
  const file = readPublicFile("penalty/freekick-scene.glb");
  const { nodes } = JSON.parse(file.toString("utf8", 20, 20 + file.readUInt32LE(12))) as { nodes: GlbNode[] };
  const objects = nodes.map(({ name, translation = [0, 0, 0], extras = {} }) => {
    const object = new THREE.Object3D();
    object.name = name;
    object.position.fromArray(translation);
    object.userData = extras;
    return object;
  });
  nodes.forEach(({ children = [] }, nodeIndex) => children.forEach((childIndex) => objects[nodeIndex].add(objects[childIndex])));
  return new THREE.Group().add(...objects.filter(({ parent }) => parent === null));
}

const { animations: penaltyAnimations, scene: skeleton } = await loadAnimations("penalty/penalty-animations.glb");
const { animations: freeKickAnimations } = await loadAnimations("penalty/freekick-animations.glb");
const ANIMATIONS = [...penaltyAnimations, ...freeKickAnimations];
const STAGE = readFreeKickStage(readFreeKickModel());
const CLIPS_BY_FOOT: Record<Avatar3dFoot, PenaltyClips> = {
  right: selectPenaltyClips(ANIMATIONS, { build: "medium", dominantFoot: "right" }, "free_kick"),
  left: selectPenaltyClips(ANIMATIONS, { build: "medium", dominantFoot: "left" }, "free_kick"),
};
// Both sides and the middle, near and far, and between them.
const PLACES: FreeKickPlace[] = [-1, -0.5, 0, 0.5, 1].flatMap((share) => {
  const angle = share * LARGEST_FREE_KICK_ANGLE;
  return [getNearestFreeKickDistance(angle), 20, FARTHEST_FREE_KICK_DISTANCE].map((distance) => ({ angle, distance }));
});
const FREE_KICK_SEQUENCE: PenaltySequence = { ...INITIAL_PENALTY_SEQUENCE, actionId: "free_kick" };

function startKick(kickTypeId: string, outcome: PenaltyOutcome, clips: PenaltyClips = CLIPS_BY_FOOT.right): PenaltySequence {
  const events: PenaltySequenceEvent[] = [
    { type: "sceneReady", kickMoments: getAllKickMoments(clips, "free_kick") },
    { type: "kickChosen", kickTypeId },
    { type: "resultReceived", outcome },
  ];
  return events.reduce(advancePenaltySequence, FREE_KICK_SEQUENCE);
}

function wait(sequence: PenaltySequence, seconds: number): PenaltySequence {
  return advancePenaltySequence(sequence, { type: "timePassed", seconds });
}

/** "clip@seconds*weight", with the first clip first. */
function describe(poses: ClipPose[]): string {
  return poses.map(({ clip, seconds, weight }) => `${clip.name}@${seconds.toFixed(2)}*${weight.toFixed(2)}`).join(" ");
}

function createCharacter({ x, y, z }: FieldPoint, turnAngle = 0) {
  const character = new THREE.Group().add(skeleton.clone());
  character.position.set(x, y, z);
  character.rotation.y = turnAngle;
  return { character, mixer: new THREE.AnimationMixer(character) };
}

/** As Goalkeeper.tsx does it. */
function poseGoalkeeper(
  { character, mixer }: ReturnType<typeof createCharacter>,
  sequence: PenaltySequence,
  clips: PenaltyClips,
  stage: KickStage,
  guessSide: GuessSide = "left",
): ClipPose[] {
  const poses = getGoalkeeperPoses(sequence, clips, 0, guessSide);
  character.rotation.y = getGoalkeeperTurnAngle(sequence, clips, stage.ballSpot, guessSide);
  poseCharacter(mixer, poses);
  character.updateMatrixWorld();
  return poses;
}

function getBonePlace(character: THREE.Object3D, boneName: string): THREE.Vector3 {
  const bone = character.getObjectByName(boneName);
  assert.ok(bone);
  return bone.getWorldPosition(new THREE.Vector3());
}

function getSmallestBoneDistance(character: THREE.Object3D, point: THREE.Vector3): number {
  let smallest = Infinity;
  character.updateMatrixWorld();
  character.traverse((bone) => {
    if (bone instanceof THREE.Bone) smallest = Math.min(smallest, bone.getWorldPosition(new THREE.Vector3()).distanceTo(point));
  });
  return smallest;
}

function getBallPlace(sequence: PenaltySequence, stage: KickStage = STAGE): THREE.Vector3 {
  const { x, y, z } = getBallState(sequence, stage).position;
  return new THREE.Vector3(x, y, z);
}

test("free kick clips: the kicker has his own for each foot, build and direction", () => {
  for (const kicker of KICKERS) {
    const foot = { right: "", left: "_left_footed" }[kicker.dominantFoot];
    const build = { lean: "_lean", medium: "", fat: "_fat" }[kicker.build];
    assert.equal(getKickerClipName("freekick_idle", kicker), `freekick_idle${foot}${build}`);
    assert.equal(getKickerClipName("freekick_kick_left", kicker), `freekick_kick${foot}_left${build}`);
    assert.equal(getKickerClipName("freekick_kick_center", kicker), `freekick_kick${foot}_center${build}`);
    assert.equal(getKickerClipName("freekick_kick_right", kicker), `freekick_kick${foot}_right${build}`);
    assert.equal(getKickerClipName("freekick_watch", kicker), `freekick_watch${foot}${build}`);
  }
});

test("free kick clips: the kicker waits, kicks and watches with the ones of his foot and build", () => {
  for (const kicker of KICKERS) {
    const clips = selectPenaltyClips(ANIMATIONS, kicker, "free_kick");
    const foot = { right: "", left: "_left_footed" }[kicker.dominantFoot];
    const build = { lean: "_lean", medium: "", fat: "_fat" }[kicker.build];
    assert.equal(describe(getKickerPoses(FREE_KICK_SEQUENCE, clips, 0.5)), `freekick_idle${foot}${build}@0.50*1.00`);
    for (const { id } of FREE_KICK_TYPES) {
      const start = startKick(id, "saved", clips);
      assert.equal(describe(getKickerPoses(wait(start, 1), clips, 0)), `freekick_kick${foot}_${id}${build}@1.00*1.00`);
      assert.equal(describe(getKickerPoses(wait(start, 3), clips, 0)), `freekick_watch${foot}${build}@0.60*1.00`);
    }
  }
});

test("free kick clips: a missing one is an error before the kick, and the penalty needs none of them", () => {
  const selectWithout = (missingName: string) => {
    return selectPenaltyClips(ANIMATIONS.filter(({ name }) => name !== missingName), { build: "fat", dominantFoot: "left" }, "free_kick");
  };
  for (const clipName of ["freekick_kick_left_footed_right_fat", "freekick_keeper_wait", "keeper_wait", "wall_stand", "wall_flinch", "wall_look_back_left"]) {
    assert.throws(() => selectWithout(clipName), new RegExp(clipName));
  }
  assert.doesNotThrow(() => selectWithout("freekick_kick_right_fat"));
  const avatarIdle = new THREE.AnimationClip("idle", 4, []);
  assert.doesNotThrow(() => selectPenaltyClips([avatarIdle, ...penaltyAnimations], { build: "medium", dominantFoot: "right" }));
});

test("free kick stage: the ball, the kicker and the wall stand where the file says", () => {
  assert.deepEqual([STAGE.ballSpot.x, STAGE.ballSpot.z], [0, 7]);
  assert.ok(Math.abs(STAGE.ballSpot.y - BALL_RADIUS) < 1e-6);
  const kickerNode = readFreeKickModel().getObjectByName("freekick_kicker");
  assert.ok(kickerNode);
  for (const dominantFoot of FEET) {
    for (const { id } of FREE_KICK_TYPES) {
      const { x, y, z } = getKickerPlace(startKick(id, "goal", CLIPS_BY_FOOT[dominantFoot]), CLIPS_BY_FOOT[dominantFoot], STAGE.ballSpot);
      assert.ok(kickerNode.position.distanceTo(new THREE.Vector3(x, y, z)) < 1e-6, `${dominantFoot} ${id}`);
    }
  }
  assert.equal(STAGE.wall.length, 4);
  for (const { place } of STAGE.wall) assert.ok(Math.abs(STAGE.ballSpot.z - place.z - 9.15) < 1e-6);
  assert.deepEqual(PENALTY_STAGE.wall, []);
});

test("free kick stage: a file without the places is an error", () => {
  assert.throws(() => readFreeKickStage(new THREE.Group()), /freekick_places/);
});

test("free kick sequence: the phases last what the clips say, and about five seconds in total", () => {
  let sequence = startKick("left", "goal");
  assert.equal(wait(sequence, CONTACT_SECONDS - 0.001).phase, "kick");
  assert.equal(wait(sequence, CONTACT_SECONDS + 0.001).phase, "flight");
  assert.equal(wait(sequence, CONTACT_SECONDS + FLIGHT_SECONDS - 0.001).phase, "flight");
  assert.equal(wait(sequence, CONTACT_SECONDS + FLIGHT_SECONDS + 0.001).phase, "reaction");
  let frames = 0;
  for (; !sequence.isFinished; frames += 1) sequence = wait(sequence, 1 / 60);
  assert.ok(Math.abs(frames / 60 - 5) < 0.05, `lasts ${frames / 60} seconds`);
});

test("free kick sequence: lasts as long without a scene", () => {
  const events: PenaltySequenceEvent[] = [
    { type: "sceneReady", kickMoments: {} },
    { type: "kickChosen", kickTypeId: "left" },
    { type: "resultReceived", outcome: "goal" },
  ];
  const sequence = events.reduce(advancePenaltySequence, FREE_KICK_SEQUENCE);
  assert.equal(wait(sequence, 1.39).phase, "kick");
  assert.equal(wait(sequence, 2.29).phase, "flight");
  assert.equal(wait(sequence, 4.99).isFinished, false);
  assert.equal(wait(sequence, 5.01).isFinished, true);
});

test("free kick ball: leaves when the clip of the kick says, with every foot, build and direction", () => {
  for (const kicker of KICKERS) {
    const clips = selectPenaltyClips(ANIMATIONS, kicker, "free_kick");
    for (const { id } of FREE_KICK_TYPES) {
      const contact = wait(startKick(id, "goal", clips), CONTACT_SECONDS);
      assert.equal(getKickerPoses(contact, clips, 0)[0].clip.userData.ballContactSeconds, CONTACT_SECONDS);
      assert.ok(Math.abs(getKickerPoses(contact, clips, 0)[0].seconds - CONTACT_SECONDS) < 1e-9);
      assert.deepEqual(getBallState(contact, STAGE).position, STAGE.ballSpot);
      assert.ok(getBallState(wait(contact, 1 / 60), STAGE).position.z < STAGE.ballSpot.z - 0.2);
    }
  }
});

test("free kick ball: goes to the chosen side with both feet, and in the net, to the gloves or out", () => {
  const sides: Record<string, number> = { left: -1, center: 0, right: 1 };
  for (const dominantFoot of FEET) {
    for (const { id } of FREE_KICK_TYPES) {
      const start = (outcome: PenaltyOutcome) => startKick(id, outcome, CLIPS_BY_FOOT[dominantFoot]);
      const atGoal = getBallPlace(wait(start("goal"), CONTACT_SECONDS + FLIGHT_SECONDS));
      assert.equal(Math.abs(atGoal.x) < 1 ? 0 : Math.sign(atGoal.x), sides[id], `${dominantFoot} ${id}`);
      assert.ok(Math.abs(atGoal.x) < GOAL_HALF_WIDTH - BALL_RADIUS && atGoal.y < GOAL_HEIGHT - BALL_RADIUS && Math.abs(atGoal.z - GOAL_LINE_Z) < 1e-6);
      assert.equal(getNetHit(getBallState(wait(start("goal"), 2.6), STAGE))?.morphName, `net_hit_${id}`);
      for (let sequence = start("missed"); !sequence.isFinished; sequence = wait(sequence, 1 / 60)) {
        const { x, y, z } = getBallPlace(sequence);
        const isInside = z < GOAL_LINE_Z && z > GOAL_LINE_Z - GOAL_DEPTH_AT_GRASS && Math.abs(x) < GOAL_HALF_WIDTH && y < GOAL_HEIGHT;
        assert.equal(isInside, false, `${dominantFoot} ${id}`);
      }
    }
  }
});

test("free kick ball: moves without jumps, is caught by the gloves and never goes through the goalkeeper", () => {
  const { character, mixer } = createCharacter({ x: 0, y: 0, z: GOALKEEPER_Z });
  const heldBall: HeldBall = { position: new THREE.Vector3(), rotation: new THREE.Quaternion() };
  for (const dominantFoot of FEET) {
    const clips = CLIPS_BY_FOOT[dominantFoot];
    for (const { id } of FREE_KICK_TYPES) {
      for (const outcome of OUTCOMES) {
        let previous = getBallPlace(startKick(id, outcome, clips));
        let closest = Infinity;
        for (let sequence = startKick(id, outcome, clips); !sequence.isFinished; sequence = wait(sequence, 1 / 120)) {
          const poses = getGoalkeeperPoses(sequence, clips, 0);
          poseCharacter(mixer, poses);
          character.updateMatrixWorld();
          moveHeldBall(heldBall, character, poses[poses.length - 1].clip);
          const ball = getBallState(sequence, STAGE).isHeld ? heldBall.position.clone() : getBallPlace(sequence);
          assert.ok(ball.distanceTo(previous) < 0.3, `${dominantFoot} ${id} ${outcome}: ${ball.distanceTo(previous)} m in one frame of ${sequence.phase}`);
          closest = Math.min(closest, getSmallestBoneDistance(character, ball));
          previous = ball;
        }
        if (outcome !== "saved") assert.ok(closest > 0.35, `${dominantFoot} ${id} ${outcome}: ${closest} m from a bone`);
      }
    }
  }
});

test("free kick goalkeeper: looks past the wall, gets ready during the run-up and dives in time", () => {
  const clips = CLIPS_BY_FOOT.right;
  const start = startKick("left", "saved");
  assert.equal(describe(getGoalkeeperPoses(FREE_KICK_SEQUENCE, clips, 1)), "freekick_keeper_wait@1.00*1.00");
  assert.equal(describe(getGoalkeeperPoses(wait(start, 0.49), clips, 1)), "freekick_keeper_wait@1.00*1.00");
  assert.equal(describe(getGoalkeeperPoses(wait(start, 0.7), clips, 1)), "freekick_keeper_wait@1.00*0.50 keeper_wait@0.20*0.50");
  assert.equal(describe(getGoalkeeperPoses(wait(start, 1.69), clips, 1)), "keeper_wait@1.19*1.00");
  assert.equal(describe(getGoalkeeperPoses(wait(start, 1.76), clips, 1)), "keeper_wait@1.26*0.50 keeper_dive_left@0.06*0.50");
  assert.equal(describe(getGoalkeeperPoses(wait(start, 2.3), clips, 1)), "keeper_dive_left@0.60*1.00");
  assert.equal(describe(getGoalkeeperPoses(wait(start, 4.6), clips, 1)), "keeper_save_pose_left@1.20*1.00");
});

test("free kick wall: every player starts at the contact minus the moment of the kick in his clip, plus his delay", () => {
  const clips = CLIPS_BY_FOOT.right;
  assert.deepEqual(STAGE.wall.map(({ clipName }) => clipName), ["wall_jump", "wall_jump", "wall_flinch", "wall_jump"]);
  assert.deepEqual(STAGE.wall.map(({ delaySeconds }) => delaySeconds), [0.05, 0, 0, 0.1]);
  assert.deepEqual(STAGE.wall.map(({ lookBackClipName }) => lookBackClipName), [
    "wall_look_back_left",
    "wall_look_back_left",
    "wall_look_back_right",
    "wall_look_back_right",
  ]);
  const start = startKick("center", "goal");
  for (const player of STAGE.wall) {
    const { clipName, delaySeconds, lookBackClipName } = player;
    const startSeconds = CONTACT_SECONDS - 0.2 + delaySeconds;
    const describeAt = (seconds: number) => describe(getWallPlayerPoses(wait(start, seconds), clips, { ...player, waitingOffsetSeconds: 0 }, 1));
    assert.equal(describeAt(startSeconds - 0.01), "wall_stand@1.00*1.00");
    assert.equal(describeAt(startSeconds + 0.06), `wall_stand@1.00*0.50 ${clipName}@0.06*0.50`);
    assert.equal(describeAt(startSeconds + 0.68), `${clipName}@0.68*1.00`);
    assert.equal(describeAt(startSeconds + 1.6), `${lookBackClipName}@0.20*1.00`);
    // His last pose stays.
    assert.equal(describeAt(4.9), `${lookBackClipName}@0.80*1.00`);
  }
});

test("free kick wall: the players do not breathe together", () => {
  const seconds = STAGE.wall.map((player) => getWallPlayerPoses(FREE_KICK_SEQUENCE, CLIPS_BY_FOOT.right, player, 0)[0].seconds.toFixed(2));
  assert.deepEqual(seconds, ["0.00", "0.70", "1.40", "2.10"]);
});

test("free kick wall: jumps while the ball passes, and the ball stays far from every player", () => {
  const players = STAGE.wall.map((player) => ({ player, ...createCharacter(player.place) }));
  for (const dominantFoot of FEET) {
    const clips = CLIPS_BY_FOOT[dominantFoot];
    for (const { id } of FREE_KICK_TYPES) {
      for (const outcome of OUTCOMES) {
        let closest = Infinity;
        let highestHips = 0;
        for (let sequence = wait(startKick(id, outcome, clips), CONTACT_SECONDS); sequence.phase === "flight"; sequence = wait(sequence, 1 / 120)) {
          const ball = getBallPlace(sequence);
          if (Math.abs(ball.z - STAGE.wall[0].place.z) > 1) continue;
          for (const { player, character, mixer } of players) {
            poseCharacter(mixer, getWallPlayerPoses(sequence, clips, player, 0));
            closest = Math.min(closest, getSmallestBoneDistance(character, ball));
            highestHips = Math.max(highestHips, character.getObjectByName("hips")?.getWorldPosition(new THREE.Vector3()).y ?? 0);
          }
        }
        // A bone is at most about 0.4 m under the skin (the top of the head), and the ball has a radius of 0.13 m.
        assert.ok(closest > 0.6, `${dominantFoot} ${id} ${outcome}: ${closest} m from a bone`);
        assert.ok(highestHips > 1, `the hips only get to ${highestHips} m`);
      }
    }
  }
});

function getDistance(first: FieldPoint, second: FieldPoint): number {
  return Math.hypot(first.x - second.x, first.y - second.y, first.z - second.z);
}

function describePlace({ angle, distance }: FreeKickPlace): string {
  return `${((angle * 180) / Math.PI).toFixed(1)} degrees, ${distance.toFixed(1)} m`;
}

test("free kick place: the place of the file changes nothing", () => {
  const place: FreeKickPlace = { angle: 0, distance: STAGE.ballSpot.z - GOAL_LINE_Z };
  const getPoints = ({ ballSpot, wall, framingPresets: { portrait, landscape } }: KickStage) => [
    ballSpot,
    ...wall.map((player) => player.place),
    ...[portrait, landscape].flatMap(({ position, target }) => [position, target]),
  ];
  for (const dominantFoot of FEET) {
    const stage = moveKickStage(STAGE, place, dominantFoot);
    getPoints(stage).forEach((point, pointIndex) => assert.ok(getDistance(point, getPoints(STAGE)[pointIndex]) < 1e-9));
    for (const { id } of FREE_KICK_TYPES) {
      for (const outcome of OUTCOMES) {
        const sequence = wait(startKick(id, outcome, CLIPS_BY_FOOT[dominantFoot]), CONTACT_SECONDS + FLIGHT_SECONDS / 2);
        const { curve, target, missedTarget } = getAllKickMoments(CLIPS_BY_FOOT[dominantFoot], "free_kick")[id].flight;
        const end = { goal: target, saved: null, missed: missedTarget }[outcome];
        // In the middle of the flight it is half way, plus the whole curve of the clip.
        if (end) assert.ok(Math.abs(getBallPlace(sequence, stage).x - end.x / 2 - curve.sideways) < 1e-6, `${dominantFoot} ${id} ${outcome}`);
      }
    }
  }
});

test("free kick place: the ball, the kicker, the wall and the cameras move together around the goal", () => {
  const goalMiddle: FieldPoint = { x: 0, y: BALL_RADIUS, z: GOAL_LINE_Z };
  for (const dominantFoot of FEET) {
    const getGroup = (stage: KickStage) => [
      stage.ballSpot,
      getKickerPlace(FREE_KICK_SEQUENCE, CLIPS_BY_FOOT[dominantFoot], stage.ballSpot),
      ...stage.wall.map(({ place }) => place),
      ...SCREEN_ASPECTS.flatMap((aspect) => {
        const { position, target } = getPenaltyFraming(aspect, dominantFoot, stage.framingPresets);
        return [position, target];
      }),
    ];
    const designedGroup = getGroup(STAGE);
    for (const place of PLACES) {
      const stage = moveKickStage(STAGE, place, dominantFoot);
      const message = `${dominantFoot} foot, ${describePlace(place)}`;
      assert.ok(Math.abs(getDistance(stage.ballSpot, goalMiddle) - place.distance) < 1e-6, message);
      assert.ok(Math.abs(getKickAngle(stage.ballSpot) - place.angle * { right: 1, left: -1 }[dominantFoot]) < 1e-9, message);
      const group = getGroup(stage);
      group.forEach((point, pointIndex) => group.forEach((otherPoint, otherIndex) => {
        const designedDistance = getDistance(designedGroup[pointIndex], designedGroup[otherIndex]);
        assert.ok(Math.abs(getDistance(point, otherPoint) - designedDistance) < 1e-6, `${message}: ${pointIndex} to ${otherIndex}`);
      }));
      // The middle of the wall is on the line from the ball to the middle of the goal.
      const wallMiddle: FieldPoint = {
        x: stage.wall.reduce((total, player) => total + player.place.x, 0) / stage.wall.length,
        y: BALL_RADIUS,
        z: stage.wall.reduce((total, player) => total + player.place.z, 0) / stage.wall.length,
      };
      assert.ok(Math.abs(getDistance(stage.ballSpot, wallMiddle) - 9.15) < 1e-6, message);
      assert.ok(Math.abs(getDistance(wallMiddle, goalMiddle) - (place.distance - 9.15)) < 1e-6, message);
    }
  }
});

test("free kick place: a left-footed kicker gets the mirror of the place and of the cameras", () => {
  const getMirror = ({ x, y, z }: FieldPoint) => ({ x: -x, y, z });
  for (const place of PLACES) {
    const rightFooted = moveKickStage(STAGE, place, "right");
    const leftFooted = moveKickStage(STAGE, place, "left");
    assert.ok(getDistance(leftFooted.ballSpot, getMirror(rightFooted.ballSpot)) < 1e-9);
    for (const aspect of SCREEN_ASPECTS) {
      const rightFraming = getPenaltyFraming(aspect, "right", rightFooted.framingPresets);
      const leftFraming = getPenaltyFraming(aspect, "left", leftFooted.framingPresets);
      assert.ok(getDistance(leftFraming.position, getMirror(rightFraming.position)) < 1e-9);
      assert.ok(getDistance(leftFraming.target, getMirror(rightFraming.target)) < 1e-9);
      assert.ok(Math.abs(leftFraming.fieldOfView - rightFraming.fieldOfView) < 1e-9);
    }
  }
});

test("free kick place: the ball leaves from the new spot and gets to the same target of the goal at the same time", () => {
  for (const dominantFoot of FEET) {
    for (const place of PLACES) {
      const stage = moveKickStage(STAGE, place, dominantFoot);
      for (const { id } of FREE_KICK_TYPES) {
        for (const outcome of OUTCOMES) {
          const message = `${dominantFoot} ${id} ${outcome}, ${describePlace(place)}`;
          const contact = wait(startKick(id, outcome, CLIPS_BY_FOOT[dominantFoot]), CONTACT_SECONDS);
          assert.deepEqual(getBallState(contact, stage).position, stage.ballSpot, message);
          // Never two frames at the same place, and always towards the goal.
          let previous = getBallPlace(contact, stage);
          for (let sequence = wait(contact, 1 / 120); sequence.phase === "flight"; sequence = wait(sequence, 1 / 120)) {
            const ball = getBallPlace(sequence, stage);
            assert.ok(ball.z < previous.z && ball.distanceTo(previous) < 0.35, message);
            previous = ball;
          }
          const arrival = wait(contact, FLIGHT_SECONDS);
          assert.ok(getBallPlace(arrival, stage).distanceTo(getBallPlace(arrival)) < 1e-6, message);
        }
        const goalState = getBallState(wait(startKick(id, "goal", CLIPS_BY_FOOT[dominantFoot]), 2.6), stage);
        assert.equal(getNetHit(goalState)?.morphName, `net_hit_${id}`);
      }
    }
  }
});

test("free kick place: the ball never goes through the net from the outside, nor through its sides", () => {
  for (const dominantFoot of FEET) {
    for (const place of PLACES) {
      const stage = moveKickStage(STAGE, place, dominantFoot);
      for (const { id } of FREE_KICK_TYPES) {
        const message = `${dominantFoot} ${id}, ${describePlace(place)}`;
        for (let sequence = startKick(id, "goal", CLIPS_BY_FOOT[dominantFoot]); !sequence.isFinished; sequence = wait(sequence, 1 / 120)) {
          const { x, z } = getBallPlace(sequence, stage);
          assert.ok(z >= GOAL_LINE_Z || Math.abs(x) < GOAL_HALF_WIDTH - BALL_RADIUS, message);
        }
        for (let sequence = startKick(id, "missed", CLIPS_BY_FOOT[dominantFoot]); !sequence.isFinished; sequence = wait(sequence, 1 / 120)) {
          const { x, y, z } = getBallPlace(sequence, stage);
          const isBesideNet = z < GOAL_LINE_Z && z > GOAL_LINE_Z - GOAL_DEPTH_AT_GRASS && y < GOAL_HEIGHT + BALL_RADIUS;
          assert.ok(!isBesideNet || Math.abs(x) > GOAL_HALF_WIDTH + BALL_RADIUS, message);
        }
      }
    }
  }
});

test("free kick place: the ball stays far from the wall and from the goalkeeper", () => {
  const goalkeeper = createCharacter({ x: 0, y: 0, z: GOALKEEPER_Z });
  for (const dominantFoot of FEET) {
    const clips = CLIPS_BY_FOOT[dominantFoot];
    for (const place of PLACES) {
      const stage = moveKickStage(STAGE, place, dominantFoot);
      const players = stage.wall.map((player) => ({ player, ...createCharacter(player.place, getKickAngle(stage.ballSpot)) }));
      for (const { id } of FREE_KICK_TYPES) {
        for (const outcome of OUTCOMES) {
          const message = `${dominantFoot} ${id} ${outcome}, ${describePlace(place)}`;
          let closestToWall = Infinity;
          const closestToGoalkeeper: Record<GuessSide, number> = { left: Infinity, right: Infinity };
          for (let sequence = wait(startKick(id, outcome, clips), CONTACT_SECONDS); sequence.phase === "flight"; sequence = wait(sequence, 1 / 60)) {
            const ball = getBallPlace(sequence, stage);
            for (const { player, character, mixer } of players) {
              if (Math.hypot(ball.x - player.place.x, ball.z - player.place.z) > 1.5) continue;
              poseCharacter(mixer, getWallPlayerPoses(sequence, clips, player, 0));
              closestToWall = Math.min(closestToWall, getSmallestBoneDistance(character, ball));
            }
            if (outcome === "saved" || ball.z > GOALKEEPER_Z + 1.5) continue;
            for (const guessSide of GUESS_SIDES) {
              poseGoalkeeper(goalkeeper, sequence, clips, stage, guessSide);
              closestToGoalkeeper[guessSide] = Math.min(closestToGoalkeeper[guessSide], getSmallestBoneDistance(goalkeeper.character, ball));
            }
          }
          // The top of the head is about 0.4 m over its bone, and the ball has a radius of 0.13 m.
          assert.ok(closestToWall > 0.57, `${message}: ${closestToWall} m from a bone of the wall`);
          for (const guessSide of GUESS_SIDES) {
            const distance = closestToGoalkeeper[guessSide];
            assert.ok(distance > 0.35, `${message}, guess ${guessSide}: ${distance} m from a bone of the goalkeeper`);
          }
        }
      }
    }
  }
});

test("free kick goalkeeper: the facing angle goes from him to the ball, also for the mirrored places", () => {
  assert.equal(getGoalkeeperFacingAngle(BALL_SPOT), 0);
  assert.equal(getGoalkeeperFacingAngle({ x: 0, y: BALL_RADIUS, z: 13 }), 0);
  assert.ok(Math.abs(getGoalkeeperFacingAngle({ x: 5, y: BALL_RADIUS, z: GOALKEEPER_Z + 5 }) - Math.PI / 4) < 1e-9);
  assert.ok(Math.abs(getGoalkeeperFacingAngle({ x: -5, y: BALL_RADIUS, z: GOALKEEPER_Z + 5 }) + Math.PI / 4) < 1e-9);
  for (const place of PLACES) {
    const [right, left] = FEET.map((dominantFoot) => moveKickStage(STAGE, place, dominantFoot).ballSpot);
    assert.ok(Math.abs(getGoalkeeperFacingAngle(right) + getGoalkeeperFacingAngle(left)) < 1e-9);
    for (const ballSpot of [right, left]) {
      const { character } = createCharacter({ x: 0, y: 0, z: GOALKEEPER_Z }, getGoalkeeperFacingAngle(ballSpot));
      const forward = character.getWorldDirection(new THREE.Vector3());
      const toBall = new THREE.Vector3(ballSpot.x, 0, ballSpot.z - GOALKEEPER_Z).normalize();
      assert.ok(forward.distanceTo(toBall) < 1e-6, describePlace(place));
    }
  }
});

test("free kick goalkeeper: faces the ball until he moves, and saves it where it arrives from every place", () => {
  const goalkeeper = createCharacter({ x: 0, y: 0, z: GOALKEEPER_Z });
  const heldBall: HeldBall = { position: new THREE.Vector3(), rotation: new THREE.Quaternion() };
  for (const dominantFoot of FEET) {
    const clips = CLIPS_BY_FOOT[dominantFoot];
    for (const place of PLACES) {
      const stage = moveKickStage(STAGE, place, dominantFoot);
      const facingAngle = getGoalkeeperFacingAngle(stage.ballSpot);
      assert.equal(getGoalkeeperTurnAngle(FREE_KICK_SEQUENCE, clips, stage.ballSpot), facingAngle);
      for (const { id } of FREE_KICK_TYPES) {
        const message = `${dominantFoot} ${id}, ${describePlace(place)}`;
        for (const outcome of OUTCOMES) {
          for (const seconds of [0, 0.7, CONTACT_SECONDS, 1.6]) {
            assert.equal(getGoalkeeperTurnAngle(wait(startKick(id, outcome, clips), seconds), clips, stage.ballSpot), facingAngle, message);
          }
        }
        const arrival = wait(startKick(id, "saved", clips), CONTACT_SECONDS + FLIGHT_SECONDS);
        const poses = poseGoalkeeper(goalkeeper, arrival, clips, stage);
        moveHeldBall(heldBall, goalkeeper.character, poses[poses.length - 1].clip);
        assert.ok(heldBall.position.distanceTo(getBallPlace(arrival, stage)) < 0.01, message);
      }
    }
  }
});

test("free kick goalkeeper: when it is a goal on a side, he dives to that side and does not get there", () => {
  const goalkeeper = createCharacter({ x: 0, y: 0, z: GOALKEEPER_Z });
  const sides = { left: -1, right: 1 };
  for (const dominantFoot of FEET) {
    const clips = CLIPS_BY_FOOT[dominantFoot];
    for (const place of PLACES) {
      const stage = moveKickStage(STAGE, place, dominantFoot);
      for (const id of ["left", "right"] as const) {
        const message = `${dominantFoot} ${id}, ${describePlace(place)}`;
        const arrival = wait(startKick(id, "goal", clips), CONTACT_SECONDS + FLIGHT_SECONDS);
        const poses = poseGoalkeeper(goalkeeper, arrival, clips, stage);
        assert.equal(poses[poses.length - 1].clip.name, `keeper_dive_${id}`, message);
        const ballReach = getBallPlace(arrival, stage).x * sides[id];
        const gloveReach = Math.max(...["hand_left", "hand_right"].map((boneName) => getBonePlace(goalkeeper.character, boneName).x * sides[id]));
        assert.ok(gloveReach > 1 && ballReach - gloveReach > 0.6, `${message}: the gloves are at ${gloveReach} m, the ball at ${ballReach} m`);
        assert.equal(describe(getGoalkeeperPoses(wait(arrival, 1), clips, 0)), `keeper_beaten_${id}@0.20*1.00`);
      }
    }
  }
});

test("free kick goalkeeper: when it is a goal in the middle, he steps to a side, comes back and is beaten in the middle", () => {
  const goalkeeper = createCharacter({ x: 0, y: 0, z: GOALKEEPER_Z });
  for (const dominantFoot of FEET) {
    const clips = CLIPS_BY_FOOT[dominantFoot];
    for (const place of PLACES) {
      const stage = moveKickStage(STAGE, place, dominantFoot);
      for (const guessSide of GUESS_SIDES) {
        const message = `${dominantFoot} guess ${guessSide}, ${describePlace(place)}`;
        const side = { left: -1, right: 1 }[guessSide];
        const getHipsReach = (seconds: number) => {
          poseGoalkeeper(goalkeeper, wait(startKick("center", "goal", clips), seconds), clips, stage, guessSide);
          return getBonePlace(goalkeeper.character, "hips").x * side;
        };
        assert.ok(Math.abs(getHipsReach(1.6)) < 0.1, message);
        const farthest = getHipsReach(2.15);
        assert.ok(farthest > 0.3 && farthest < 0.6, `${message}: ${farthest} m to the side`);
        const crossing = getHipsReach(CONTACT_SECONDS + FLIGHT_SECONDS);
        assert.ok(crossing > 0.2 && crossing < farthest, `${message}: ${crossing} m to the side when the ball crosses the line`);
        for (const seconds of [2.7, 3.5, 4.5]) assert.ok(Math.abs(getHipsReach(seconds)) < 0.3, message);
        const end = getGoalkeeperPoses(wait(startKick("center", "goal", clips), 3.65), clips, 0, guessSide);
        assert.equal(describe(end), "keeper_beaten@1.00*1.00");
      }
    }
  }
});

test("free kick goalkeeper: moves without jumps in every goal", () => {
  const goalkeeper = createCharacter({ x: 0, y: 0, z: GOALKEEPER_Z });
  const clips = CLIPS_BY_FOOT.right;
  const stage = moveKickStage(STAGE, PLACES[0], "right");
  for (const { id } of FREE_KICK_TYPES) {
    for (const guessSide of GUESS_SIDES) {
      const getPlaces = (sequence: PenaltySequence) => {
        poseGoalkeeper(goalkeeper, sequence, clips, stage, guessSide);
        return ["hips", "head", "hand_left", "hand_right", "foot_left", "foot_right"].map((boneName) => getBonePlace(goalkeeper.character, boneName));
      };
      let previous = getPlaces(startKick(id, "goal", clips));
      for (let sequence = startKick(id, "goal", clips); !sequence.isFinished; sequence = wait(sequence, 1 / 120)) {
        const places = getPlaces(sequence);
        places.forEach((place, placeIndex) => assert.ok(place.distanceTo(previous[placeIndex]) < 0.12, `${id} ${guessSide} in ${sequence.phase}`));
        previous = places;
      }
    }
  }
});

test("free kick guess: both sides are possible, and the clip goes forward and then back to its start", () => {
  assert.equal(pickGuessSide(() => 0), "left");
  assert.equal(pickGuessSide(() => 0.49), "left");
  assert.equal(pickGuessSide(() => 0.5), "right");
  assert.equal(new Set(Array.from({ length: 200 }, () => pickGuessSide())).size, 2);
  const thereAndBack = { clipSeconds: 0.3, thereSeconds: 0.4, pauseSeconds: 0.1, backSeconds: 0.5 };
  const getClipSeconds = (seconds: number) => Number(getThereAndBackClipSeconds(thereAndBack, seconds).toFixed(6));
  assert.equal(getThereAndBackDuration(thereAndBack), 1);
  assert.deepEqual([-1, 0, 0.2, 0.4, 0.5, 0.75, 1, 2].map(getClipSeconds), [0, 0, 0.15, 0.3, 0.3, 0.15, 0, 0]);
});

const SCREEN_ASPECTS = [360 / 640, 390 / 844, 768 / 1024, 1280 / 720, 844 / 390];

/** Where a point is on the screen: from -1 to 1 in both directions. */
function project({ x, y, z }: FieldPoint, aspect: number, dominantFoot: Avatar3dFoot, stage: KickStage = STAGE): THREE.Vector3 {
  const { position, target, fieldOfView } = getPenaltyFraming(aspect, dominantFoot, stage.framingPresets);
  const camera = new THREE.PerspectiveCamera(fieldOfView, aspect, 0.5, 80);
  camera.position.set(position.x, position.y, position.z);
  camera.lookAt(target.x, target.y, target.z);
  camera.updateMatrixWorld();
  return new THREE.Vector3(x, y, z).project(camera);
}

test("free kick framing: uses the cameras of the file, and the ones of the penalty stay the default", () => {
  const { portrait, landscape } = STAGE.framingPresets;
  assert.deepEqual(portrait, { position: { x: -0.2, y: 5.2, z: 22 }, target: { x: -0.05, y: 0, z: 3.2 }, fieldOfView: 33 });
  assert.deepEqual(landscape, { position: { x: 1.4, y: 5.4, z: 24 }, target: { x: 0, y: 0, z: 3 }, fieldOfView: 25 });
  assert.deepEqual(getPenaltyFraming(390 / 844, "right", STAGE.framingPresets).position, portrait.position);
  assert.deepEqual(getPenaltyFraming(1440 / 900, "right", STAGE.framingPresets).position, landscape.position);
  for (const aspect of SCREEN_ASPECTS) assert.deepEqual(getPenaltyFraming(aspect, "left"), getPenaltyFraming(aspect, "left", PENALTY_FRAMING_PRESETS));
});

test("free kick framing: is the mirror for a left-footed kicker", () => {
  for (const aspect of SCREEN_ASPECTS) {
    const rightFooted = getPenaltyFraming(aspect, "right", STAGE.framingPresets);
    const leftFooted = getPenaltyFraming(aspect, "left", STAGE.framingPresets);
    assert.equal(leftFooted.position.x, -rightFooted.position.x);
    assert.equal(leftFooted.target.x, -rightFooted.target.x);
    assert.ok(Math.abs(leftFooted.fieldOfView - rightFooted.fieldOfView) < 1e-9);
  }
});

test("free kick framing: the ball, the wall, the goal and the goalkeeper are on the screen, above the buttons", () => {
  for (const dominantFoot of FEET) {
    for (const stage of [STAGE, ...PLACES.map((place) => moveKickStage(STAGE, place, dominantFoot))]) {
      const importantPoints: FieldPoint[] = [
        stage.ballSpot,
        ...stage.wall.flatMap(({ place }) => [place, { ...place, y: 2.15 }]),
        ...[-1, 1].flatMap((side) => [0, GOAL_HEIGHT].map((y) => ({ x: side * GOAL_HALF_WIDTH, y, z: GOAL_LINE_Z }))),
        { x: 0, y: 1.8, z: GOALKEEPER_Z },
      ];
      for (const aspect of SCREEN_ASPECTS) {
        for (const point of importantPoints) {
          const { x, y } = project(point, aspect, dominantFoot, stage);
          assert.ok(Math.abs(x) < 1 && y < 1 && y > -0.6, `${dominantFoot} foot, aspect ${aspect}: (${point.x}, ${point.y}, ${point.z})`);
        }
      }
    }
  }
});

test("free kick mock: has its own development options, which a production build ignores", (context) => {
  const previousEnvironment = process.env.NODE_ENV;
  context.after(() => {
    Reflect.deleteProperty(globalThis, "window");
    if (previousEnvironment === undefined) Reflect.deleteProperty(process.env, "NODE_ENV");
    else Reflect.set(process.env, "NODE_ENV", previousEnvironment);
  });
  Reflect.set(globalThis, "window", { location: { search: "?freeKickOutcome=saved&freeKickReady&freeKickPlace=left" } });
  Reflect.set(process.env, "NODE_ENV", "development");
  assert.deepEqual([getForcedPenaltyOutcome("free_kick"), isKickForcedReady("free_kick")], ["saved", true]);
  assert.equal(getForcedFreeKickSide(), "left");
  assert.deepEqual([getForcedPenaltyOutcome("penalty"), isKickForcedReady("penalty")], [null, false]);

  Reflect.set(process.env, "NODE_ENV", "production");
  assert.deepEqual([getForcedPenaltyOutcome("free_kick"), isKickForcedReady("free_kick")], [null, false]);
  assert.equal(getForcedFreeKickSide(), null);

  Reflect.set(process.env, "NODE_ENV", "development");
  Reflect.set(globalThis, "window", { location: { search: "?freeKickPlace=behind" } });
  assert.equal(getForcedFreeKickSide(), null);
});
