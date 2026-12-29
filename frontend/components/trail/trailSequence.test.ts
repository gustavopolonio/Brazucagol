import assert from "node:assert/strict";
import { test } from "node:test";

import {
  advanceTrailSequence,
  canCloseTrail,
  getWrongStepIndex,
  INITIAL_TRAIL_SEQUENCE,
  isTimedTrailPhase,
  type TrailPhase,
  type TrailSequence,
  type TrailSequenceEvent,
} from "./trailSequence.ts";
import { getBallPoint, getGoalkeeperPoint, getPieceStatus, TRAIL_STEPS } from "./trailSteps.ts";

const ALL_PHASES: TrailPhase[] = ["ready", "waiting", "choosing", "passing", "shot", "lost", "result", "closing", "failed"];
/** One draw for each wrong step. */
const WRONG_STEP_DRAWS = [0.1, 0.5, 0.9];

const [defencePieces, midfieldPieces, attackPieces] = TRAIL_STEPS.map(({ pieces }) => pieces.map(({ id }) => id));
const ALL_PICKS = defencePieces.flatMap((defence) => midfieldPieces.flatMap((midfield) => attackPieces.map((attack) => [defence, midfield, attack])));

function send(sequence: TrailSequence, ...events: TrailSequenceEvent[]): TrailSequence {
  return events.reduce(advanceTrailSequence, sequence);
}

function endPhase(sequence: TrailSequence): TrailSequence {
  assert.ok(isTimedTrailPhase(sequence.phase), `${sequence.phase} does not end by itself`);
  return send(sequence, { type: "phaseEnded", phase: sequence.phase });
}

function pickPiece(pieceId: string): TrailSequenceEvent {
  return { type: "piecePicked", pieceId };
}

/** The first pick, and the answer to it. */
function startMove(isGoal: boolean, wrongStepDraw = 0, firstPieceId = "defence-1"): TrailSequence {
  return send(INITIAL_TRAIL_SEQUENCE, pickPiece(firstPieceId), { type: "resultReceived", isGoal, wrongStepDraw });
}

/** The player goes on picking until the scene tells the result. */
function play(picks: string[], isGoal: boolean, wrongStepDraw = 0): { phases: TrailPhase[]; sequence: TrailSequence } {
  let sequence = startMove(isGoal, wrongStepDraw, picks[0]);
  const phases = [sequence.phase];
  while (sequence.phase !== "result") {
    sequence = sequence.phase === "choosing"
      ? send(sequence, pickPiece(picks[sequence.pickedPieceIds.length]))
      : endPhase(sequence);
    phases.push(sequence.phase);
  }
  return { phases, sequence };
}

function countPieces(sequence: TrailSequence, wantedStatus: string): number {
  return TRAIL_STEPS.flatMap(({ pieces }, stepIndex) => pieces.filter(({ id }) => getPieceStatus(sequence, stepIndex, id) === wantedStatus)).length;
}

function isBallInNet(sequence: TrailSequence): boolean {
  const { along, across } = getBallPoint(sequence);
  return along > 90 && across > 40 && across < 60;
}

test("the board has 4 pieces in the defence, 3 in the midfield and 3 in the attack", () => {
  assert.deepEqual(TRAIL_STEPS.map(({ id, pieces }) => [id, pieces.length]), [["defence", 4], ["midfield", 3], ["attack", 3]]);
  assert.equal(ALL_PICKS.length, 36);
  assert.equal(new Set(TRAIL_STEPS.flatMap(({ pieces }) => pieces.map(({ id }) => id))).size, 10);
});

test("a goal has no wrong step, and without one each step is the wrong one with the same chance", () => {
  assert.equal(getWrongStepIndex(true, 0.5), null);
  assert.deepEqual([0, 0.33, 0.34, 0.66, 0.67, 0.999, 1].map((draw) => getWrongStepIndex(false, draw)), [0, 0, 1, 1, 2, 2, 2]);
});

test("a goal: whatever the player picks, all the picks are correct and the ball ends in the net", () => {
  for (const picks of ALL_PICKS) {
    const { phases, sequence } = play(picks, true);
    assert.deepEqual(phases, ["passing", "choosing", "passing", "choosing", "passing", "shot", "result"]);
    assert.deepEqual([countPieces(sequence, "correct"), countPieces(sequence, "wrong")], [3, 0]);
    assert.ok(isBallInNet(sequence));
    assert.notEqual(getGoalkeeperPoint(sequence).across, getBallPoint(sequence).across);
  }
});

test("no goal: whatever the player picks, exactly one step is wrong, the move ends there and the ball is not in the net", () => {
  for (const picks of ALL_PICKS) {
    WRONG_STEP_DRAWS.forEach((wrongStepDraw, wrongStepIndex) => {
      const { phases, sequence } = play(picks, false, wrongStepDraw);
      assert.deepEqual([countPieces(sequence, "correct"), countPieces(sequence, "wrong")], [wrongStepIndex, 1]);
      assert.equal(getPieceStatus(sequence, wrongStepIndex, picks[wrongStepIndex]), "wrong");
      assert.equal(sequence.pickedPieceIds.length, wrongStepIndex + 1);
      assert.equal(phases.at(-2), wrongStepIndex === 2 ? "shot" : "lost");
      assert.ok(!isBallInNet(sequence));
    });
  }
});

test("the goalkeeper only moves for a shot, and gets to the one of a wrong piece", () => {
  const cutMove = play(["defence-1"], false, WRONG_STEP_DRAWS[0]).sequence;
  assert.deepEqual(getGoalkeeperPoint(cutMove), getGoalkeeperPoint(INITIAL_TRAIL_SEQUENCE));
  const savedShot = play(["defence-1", "midfield-1", "attack-3"], false, WRONG_STEP_DRAWS[2]).sequence;
  assert.equal(getGoalkeeperPoint(savedShot).across, getBallPoint(savedShot).across);
});

test("the first pick is a piece of the defence, and only starts the wait for the result", () => {
  assert.equal(countPieces(INITIAL_TRAIL_SEQUENCE, "selectable"), 4);
  for (const pieceId of [...midfieldPieces, ...attackPieces, "unknown"]) {
    assert.equal(send(INITIAL_TRAIL_SEQUENCE, pickPiece(pieceId)), INITIAL_TRAIL_SEQUENCE);
  }

  for (const pieceId of defencePieces) {
    const waiting = send(INITIAL_TRAIL_SEQUENCE, pickPiece(pieceId));
    assert.deepEqual([waiting.phase, waiting.pickedPieceIds, waiting.isGoal], ["waiting", [pieceId], null]);
    assert.equal(getPieceStatus(waiting, 0, pieceId), "picked");
    assert.equal(countPieces(waiting, "selectable"), 0);
    assert.deepEqual(getBallPoint(waiting), getBallPoint(INITIAL_TRAIL_SEQUENCE));
    for (const otherPieceId of ["defence-3", "midfield-1"]) assert.equal(send(waiting, pickPiece(otherPieceId)), waiting);
  }
});

test("the player picks in order, one piece of each step, and only when it is his turn", () => {
  const passing = startMove(true);
  assert.notDeepEqual(getBallPoint(passing), getBallPoint(INITIAL_TRAIL_SEQUENCE));
  assert.equal(countPieces(passing, "selectable"), 0);
  assert.equal(send(passing, pickPiece("midfield-1")), passing);

  const midfieldStep = endPhase(passing);
  assert.equal(countPieces(midfieldStep, "selectable"), 3);
  for (const pieceId of [...defencePieces, ...attackPieces]) assert.equal(send(midfieldStep, pickPiece(pieceId)), midfieldStep);

  const attackStep = endPhase(send(midfieldStep, pickPiece("midfield-1")));
  assert.equal(countPieces(attackStep, "selectable"), 3);
  assert.equal(send(attackStep, pickPiece("midfield-2")), attackStep);
});

test("a pick says nothing about the result until the ball gets to the piece", () => {
  const passing = startMove(false, WRONG_STEP_DRAWS[0], "defence-2");
  assert.equal(getPieceStatus(passing, 0, "defence-2"), "picked");
  assert.deepEqual(getBallPoint(passing), getBallPoint(startMove(true, 0, "defence-2")));
  assert.equal(getPieceStatus(endPhase(passing), 0, "defence-2"), "wrong");
});

test("a failure ends the wait with its text, and there is no move", () => {
  const waiting = send(INITIAL_TRAIL_SEQUENCE, pickPiece("defence-1"));
  const failed = send(waiting, { type: "resultFailed", failureText: "Aguarde" });
  assert.deepEqual([failed.phase, failed.failureText, failed.isOutcomeShown], ["failed", "Aguarde", true]);
  assert.deepEqual(getBallPoint(failed), getBallPoint(INITIAL_TRAIL_SEQUENCE));
  assert.equal(send(waiting, { type: "resultFailed" }).failureText, null);
  assert.equal(send(failed, { type: "resultReceived", isGoal: true, wrongStepDraw: 0 }), failed);
  assert.equal(countPieces(failed, "selectable"), 0);
});

test("the result only arrives once, and only after the first pick", () => {
  const result: TrailSequenceEvent = { type: "resultReceived", isGoal: true, wrongStepDraw: 0 };
  assert.equal(send(INITIAL_TRAIL_SEQUENCE, result), INITIAL_TRAIL_SEQUENCE);
  assert.equal(send(INITIAL_TRAIL_SEQUENCE, { type: "resultFailed" }), INITIAL_TRAIL_SEQUENCE);
  const passing = startMove(false);
  assert.equal(send(passing, result), passing);
  assert.equal(send(passing, { type: "resultFailed" }), passing);
});

test("the scene can be closed at any moment, and remembers if it told the result", () => {
  assert.deepEqual(ALL_PHASES.filter((phase) => !canCloseTrail({ ...INITIAL_TRAIL_SEQUENCE, phase })), ["closing"]);

  const closedEarly = send(startMove(true), { type: "closeRequested" });
  assert.deepEqual([closedEarly.phase, closedEarly.isOutcomeShown], ["closing", false]);
  assert.equal(endPhase(closedEarly).isFinished, true);

  const closedWhileWaiting = send(INITIAL_TRAIL_SEQUENCE, pickPiece("defence-1"), { type: "closeRequested" });
  assert.deepEqual([closedWhileWaiting.phase, closedWhileWaiting.isOutcomeShown], ["closing", false]);
  assert.deepEqual(getBallPoint(closedWhileWaiting), getBallPoint(INITIAL_TRAIL_SEQUENCE));

  const { sequence } = play(["defence-1", "midfield-1", "attack-1"], true);
  assert.deepEqual([endPhase(sequence).phase, endPhase(sequence).isOutcomeShown], ["closing", true]);
});

test("the end of a phase that is already over changes nothing", () => {
  const { sequence } = play(["defence-1", "midfield-1", "attack-1"], true);
  assert.equal(send(sequence, { type: "phaseEnded", phase: "shot" }), sequence);
  const finished = endPhase(endPhase(sequence));
  assert.equal(send(finished, { type: "phaseEnded", phase: "closing" }), finished);
});
