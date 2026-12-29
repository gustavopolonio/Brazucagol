import { TRAIL_STEPS } from "./trailSteps.ts";

// "ready" lasts until the player starts the move, "waiting" until the result arrives, "choosing" until he picks a piece, and
// "failed" (there was no result) until he closes it. "passing" and "choosing" repeat for each step.
export type TrailPhase = "ready" | "waiting" | "choosing" | "passing" | "shot" | "lost" | "result" | "closing" | "failed";
export type TimedTrailPhase = Exclude<TrailPhase, "ready" | "waiting" | "choosing" | "failed">;

export const TRAIL_PHASE_SECONDS: Record<TimedTrailPhase, number> = {
  // The ball gets to the piece when it ends, and shows if it was the wrong one.
  passing: 0.75,
  shot: 1.1,
  lost: 1.1,
  result: 2,
  closing: 0.35,
};

export type TrailSequence = {
  phase: TrailPhase;
  // From the server, before the first pick. No pick changes it.
  isGoal: boolean | null;
  // The step whose piece is the wrong one, whichever the player picks. Null when it is a goal.
  wrongStepIndex: number | null;
  // One for each step, in order.
  pickedPieceIds: readonly string[];
  // How many of them already showed if they were the wrong one.
  revealedStepCount: number;
  // The ball left the last piece: to the goal, or because the move was cut.
  isMoveOver: boolean;
  // The scene told how the attempt ended, so nobody else has to.
  isOutcomeShown: boolean;
  // Why there is no result, when "failed" has a better text than the neutral one.
  failureText: string | null;
  isFinished: boolean;
};

export type TrailSequenceEvent =
  | { type: "started" }
  // `wrongStepDraw`, from 0 to 1, chooses the wrong step when it is not a goal.
  | { type: "resultReceived"; isGoal: boolean; wrongStepDraw: number }
  | { type: "resultFailed"; failureText?: string | null }
  | { type: "piecePicked"; pieceId: string }
  | { type: "phaseEnded"; phase: TimedTrailPhase }
  | { type: "closeRequested" };

export const INITIAL_TRAIL_SEQUENCE: TrailSequence = {
  phase: "ready",
  isGoal: null,
  wrongStepIndex: null,
  pickedPieceIds: [],
  revealedStepCount: 0,
  isMoveOver: false,
  isOutcomeShown: false,
  failureText: null,
  isFinished: false,
};

export function getWrongStepIndex(isGoal: boolean, wrongStepDraw: number): number | null {
  return isGoal ? null : Math.min(TRAIL_STEPS.length - 1, Math.floor(wrongStepDraw * TRAIL_STEPS.length));
}

export function isTimedTrailPhase(phase: TrailPhase): phase is TimedTrailPhase {
  return phase in TRAIL_PHASE_SECONDS;
}

/** Also in the middle of the move: the action bar then tells the result. */
export function canCloseTrail({ phase }: TrailSequence): boolean {
  return phase !== "closing";
}

function pickPiece(sequence: TrailSequence, pieceId: string): TrailSequence {
  const { phase, pickedPieceIds } = sequence;
  const isInStep = TRAIL_STEPS[pickedPieceIds.length]?.pieces.some(({ id }) => id === pieceId);

  return phase === "choosing" && isInStep ? { ...sequence, phase: "passing", pickedPieceIds: [...pickedPieceIds, pieceId] } : sequence;
}

/** The ball got to the piece of the last pick. */
function endPass(sequence: TrailSequence): TrailSequence {
  const revealedStepCount = sequence.pickedPieceIds.length;

  // The last piece always shoots, even the wrong one.
  if (revealedStepCount === TRAIL_STEPS.length) {
    return { ...sequence, phase: "shot", revealedStepCount, isMoveOver: true };
  }

  return sequence.wrongStepIndex === revealedStepCount - 1
    ? { ...sequence, phase: "lost", revealedStepCount, isMoveOver: true }
    : { ...sequence, phase: "choosing", revealedStepCount };
}

function endPhase(sequence: TrailSequence, endedPhase: TimedTrailPhase): TrailSequence {
  if (sequence.phase !== endedPhase || sequence.isFinished) {
    return sequence;
  }

  switch (endedPhase) {
  case "passing":
    return endPass(sequence);
  case "shot":
  case "lost":
    return { ...sequence, phase: "result", isOutcomeShown: true };
  case "result":
    return { ...sequence, phase: "closing" };
  case "closing":
    return { ...sequence, isFinished: true };
  }
}

/** Events that do not belong to the current phase change nothing. */
export function advanceTrailSequence(sequence: TrailSequence, event: TrailSequenceEvent): TrailSequence {
  const { phase } = sequence;

  switch (event.type) {
  case "started":
    return phase === "ready" ? { ...sequence, phase: "waiting" } : sequence;
  case "resultReceived":
    return phase === "waiting"
      ? { ...sequence, phase: "choosing", isGoal: event.isGoal, wrongStepIndex: getWrongStepIndex(event.isGoal, event.wrongStepDraw) }
      : sequence;
  case "resultFailed":
    return phase === "waiting" ? { ...sequence, phase: "failed", isOutcomeShown: true, failureText: event.failureText ?? null } : sequence;
  case "piecePicked":
    return pickPiece(sequence, event.pieceId);
  case "phaseEnded":
    return endPhase(sequence, event.phase);
  case "closeRequested":
    return canCloseTrail(sequence) ? { ...sequence, phase: "closing" } : sequence;
  }
}
