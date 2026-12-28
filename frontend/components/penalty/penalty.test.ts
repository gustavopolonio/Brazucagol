import assert from "node:assert/strict";
import { test } from "node:test";

import * as THREE from "three";

import { getBallState, getBounceHeight, getNetHit, NET_BULGE_DEPTH } from "./ballMotion.ts";
import { getGoalkeeperState } from "./goalkeeperMotions.ts";
import { getKickerState } from "./kickerMotions.ts";
import { BALL_RADIUS, BALL_SPOT, GOAL_DEPTH_AT_GRASS, GOAL_HALF_WIDTH, GOAL_HEIGHT, GOAL_LINE_Z, getNetDepth } from "./penaltyField.ts";
import { getPenaltyFraming, getPenaltyPixelRatio } from "./penaltyFraming.ts";
import { getPenaltyKickType, PENALTY_KICK_TYPES } from "./penaltyKickTypes.ts";
import { startPenaltyResultDeadline } from "./penaltyResultDeadline.ts";
import {
  advancePenaltySequence,
  canClosePenalty,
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
import { createGeometryCopier } from "./scene/geometryCopies.ts";

const OUTCOMES: PenaltyOutcome[] = ["goal", "saved", "missed"];
const TOTAL_SECONDS = Object.values(PENALTY_PHASE_SECONDS).reduce((total, seconds) => total + seconds, 0);

function play(events: PenaltySequenceEvent[], start: PenaltySequence = INITIAL_PENALTY_SEQUENCE): PenaltySequence {
  return events.reduce(advancePenaltySequence, start);
}

function startKick(kickTypeId: string, outcome: PenaltyOutcome): PenaltySequence {
  return play([{ type: "sceneReady" }, { type: "kickChosen", kickTypeId }, { type: "resultReceived", outcome }]);
}

function getStartOf(phase: (typeof TIMED_PENALTY_PHASES)[number]): number {
  return TIMED_PENALTY_PHASES.slice(0, TIMED_PENALTY_PHASES.indexOf(phase)).reduce((total, earlier) => total + PENALTY_PHASE_SECONDS[earlier], 0);
}

function wait(sequence: PenaltySequence, seconds: number): PenaltySequence {
  return advancePenaltySequence(sequence, { type: "timePassed", seconds });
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
  for (const { goalkeeperAnimations } of PENALTY_KICK_TYPES) assert.notEqual(goalkeeperAnimations.save, goalkeeperAnimations.beaten);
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
  sequence = play([{ type: "sceneReady" }], sequence);
  note();
  sequence = play([{ type: "kickChosen", kickTypeId: "left" }, { type: "resultReceived", outcome: "goal" }], sequence);
  let frames = 0;
  while (!sequence.isFinished) {
    note();
    sequence = wait(sequence, 1 / 60);
    frames += 1;
  }
  assert.deepEqual(phases, ["idle", "choosing", "runUp", "kick", "flight", "reaction", "result", "closing"]);
  assert.ok(Math.abs(frames / 60 - TOTAL_SECONDS) < 0.05);
});

test("sequence: waits for the scene, for the choice and for the result", () => {
  assert.equal(wait(INITIAL_PENALTY_SEQUENCE, 60).phase, "idle");
  const choosing = play([{ type: "sceneReady" }]);
  assert.equal(wait(choosing, 60).phase, "choosing");
  assert.equal(wait(play([{ type: "kickChosen", kickTypeId: "left" }], choosing), 1).phase, "choosing");
});

test("sequence: choosing locks the input", () => {
  const chosen = play([{ type: "sceneReady" }, { type: "kickChosen", kickTypeId: "left" }]);
  assert.equal(play([{ type: "kickChosen", kickTypeId: "right" }], chosen).kickTypeId, "left");
  assert.equal(play([{ type: "kickChosen", kickTypeId: "right" }], startKick("left", "goal")).kickTypeId, "left");
});

test("sequence: ignores events out of their phase", () => {
  assert.equal(play([{ type: "kickChosen", kickTypeId: "left" }]), INITIAL_PENALTY_SEQUENCE);
  assert.equal(play([{ type: "resultReceived", outcome: "goal" }]), INITIAL_PENALTY_SEQUENCE);
  const running = startKick("left", "goal");
  assert.equal(play([{ type: "resultReceived", outcome: "saved" }], running), running);
  assert.equal(play([{ type: "sceneReady" }], running), running);
});

test("sequence: a long frame does not lose time", () => {
  const sequence = wait(startKick("center", "saved"), getStartOf("reaction") + 0.1);
  assert.equal(sequence.phase, "reaction");
  assert.ok(Math.abs(sequence.phaseSeconds - 0.1) < 1e-9);
  assert.equal(wait(startKick("center", "saved"), 100).isFinished, true);
});

test("sequence: can be closed until the player chooses", () => {
  for (const events of [[], [{ type: "sceneReady" }]] as PenaltySequenceEvent[][]) {
    const open = play(events);
    assert.equal(canClosePenalty(open), true);
    const closing = play([{ type: "closeRequested" }], open);
    assert.equal(closing.phase, "closing");
    assert.equal(wait(closing, PENALTY_PHASE_SECONDS.closing).isFinished, true);
  }
});

test("sequence: choosing commits the kick, so it cannot be closed while it waits or during the kick", () => {
  const waiting = play([{ type: "sceneReady" }, { type: "kickChosen", kickTypeId: "left" }]);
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
  const waiting = play([{ type: "sceneReady" }, { type: "kickChosen", kickTypeId: "left" }]);
  const failed = play([{ type: "resultTimedOut" }], waiting);
  assert.equal(failed.phase, "failed");
  assert.equal(play([{ type: "resultReceived", outcome: "goal" }], failed), failed);
});

test("sequence: the time of the animations never decides that the result is late", () => {
  const waiting = play([{ type: "sceneReady" }, { type: "kickChosen", kickTypeId: "left" }]);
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
    let sequence = play([{ type: "sceneReady" }, { type: "kickChosen", kickTypeId: "left" }]);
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
  const failed = play([{ type: "sceneReady" }, { type: "kickChosen", kickTypeId: "left" }, { type: "resultFailed" }]);
  assert.equal(failed.phase, "failed");
  assert.equal(wait(failed, 60).phase, "failed");
  assert.equal(play([{ type: "resultReceived", outcome: "goal" }], failed), failed);
  assert.deepEqual(getBallState(failed).position, BALL_SPOT);
  assert.equal(getKickerState(failed, "placeKick").animation, "idle");
  assert.equal(canClosePenalty(failed), true);
  const closing = play([{ type: "closeRequested" }], failed);
  assert.equal(closing.phase, "closing");
  assert.equal(wait(closing, PENALTY_PHASE_SECONDS.closing).isFinished, true);
});

test("sequence: a scene that cannot be loaded only leaves the way out", () => {
  const failed = play([{ type: "sceneFailed" }]);
  assert.equal(failed.phase, "failed");
  assert.equal(play([{ type: "sceneReady" }, { type: "kickChosen", kickTypeId: "left" }], failed), failed);
  assert.equal(play([{ type: "closeRequested" }], failed).phase, "closing");
  const choosing = play([{ type: "sceneReady" }]);
  assert.equal(play([{ type: "sceneFailed" }], choosing), choosing);
});

test("sequence: a failure only counts while the result is pending", () => {
  const choosing = play([{ type: "sceneReady" }]);
  const running = startKick("left", "goal");
  for (const type of ["resultFailed", "resultTimedOut"] as const) {
    for (const sequence of [INITIAL_PENALTY_SEQUENCE, choosing, running]) assert.equal(play([{ type }], sequence), sequence);
  }
});

test("sequence: seconds since a phase are negative before it and keep counting after it", () => {
  const sequence = wait(startKick("left", "goal"), getStartOf("flight") + 0.2);
  assert.ok(Math.abs(getSecondsSincePhase(sequence, "flight") - 0.2) < 1e-9);
  assert.ok(Math.abs(getSecondsSincePhase(sequence, "kick") - 0.2 - PENALTY_PHASE_SECONDS.kick) < 1e-9);
  assert.ok(getSecondsSincePhase(sequence, "reaction") < 0);
  assert.equal(getSecondsSincePhase(INITIAL_PENALTY_SEQUENCE, "runUp"), -Infinity);
});

test("ball: stays on the spot until the foot meets it", () => {
  assert.deepEqual(getBallState(INITIAL_PENALTY_SEQUENCE).position, BALL_SPOT);
  assert.deepEqual(getBallState(wait(startKick("left", "goal"), getStartOf("flight") - 0.01)).position, BALL_SPOT);
});

test("ball: moves without jumps in every direction with every result", () => {
  for (const { id } of PENALTY_KICK_TYPES) {
    for (const outcome of OUTCOMES) {
      let sequence = startKick(id, outcome);
      let previous = getBallState(sequence).position;
      while (!sequence.isFinished) {
        sequence = wait(sequence, 1 / 120);
        const { position } = getBallState(sequence);
        const distance = Math.hypot(position.x - previous.x, position.y - previous.y, position.z - previous.z);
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
    const { hands } = getGoalkeeperState(atLine, 0);
    assert.ok(Math.hypot(hands.x - ball.x, hands.y - ball.y) > 1.2, id);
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

test("saved: the ball reaches the goalkeeper's hands and stays there", () => {
  for (const { id, target } of PENALTY_KICK_TYPES) {
    const caught = wait(startKick(id, "saved"), getStartOf("reaction"));
    const { hands } = getGoalkeeperState(caught, 0);
    assert.ok(Math.hypot(hands.x - target.x, hands.y - target.y) < 0.02, id);
    const end = wait(startKick(id, "saved"), getStartOf("closing"));
    assert.deepEqual(getBallState(end).position, getGoalkeeperState(end, 0).hands);
    assert.ok(getBallState(end).position.z > GOAL_LINE_Z);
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

test("kicker: runs only during the run-up and ends behind the ball", () => {
  const before = getKickerState(INITIAL_PENALTY_SEQUENCE, "placeKick");
  assert.equal(before.animation, "idle");
  assert.equal(before.swing.weight, 0);
  assert.equal(getKickerState(wait(startKick("left", "goal"), 0.5), "placeKick").animation, "run");
  const contact = getKickerState(wait(startKick("left", "goal"), getStartOf("flight")), "placeKick");
  assert.equal(contact.animation, "idle");
  assert.equal(contact.swing.weight, 1);
  assert.ok(contact.z > 0 && contact.z < 0.5 && contact.z < before.z);
});

test("framing: the whole goal fits in the width of phones, tablets and desktops", () => {
  for (const aspect of [360 / 800, 390 / 844, 768 / 1024, 1, 1440 / 900, 844 / 390]) {
    const { position, target, fieldOfView } = getPenaltyFraming(aspect);
    const viewAngle = Math.atan2(target.x - position.x, position.z - target.z);
    const halfWidthAngle = Math.atan(Math.tan((fieldOfView * Math.PI) / 360) * aspect);
    for (const side of [-1, 1]) {
      const postAngle = Math.atan2(side * GOAL_HALF_WIDTH - position.x, position.z - GOAL_LINE_Z) - viewAngle;
      assert.ok(Math.abs(postAngle) < halfWidthAngle, `aspect ${aspect}`);
    }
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
