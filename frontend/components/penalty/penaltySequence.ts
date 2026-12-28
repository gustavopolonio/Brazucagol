export type PenaltyOutcome = "goal" | "saved" | "missed";

// "idle" lasts until the scene is loaded, "choosing" until the player chose and the result arrived, and "failed" (there was
// no scene or no result) until the player closes it.
export type PenaltyPhase = "idle" | "choosing" | "failed" | "runUp" | "kick" | "flight" | "reaction" | "result" | "closing";
export type TimedPenaltyPhase = Exclude<PenaltyPhase, "idle" | "choosing" | "failed">;

export const TIMED_PENALTY_PHASES: readonly TimedPenaltyPhase[] = ["runUp", "kick", "flight", "reaction", "result", "closing"];

// Seconds. The foot meets the ball when "kick" ends and the ball reaches the goal when "flight" ends.
export const PENALTY_PHASE_SECONDS: Record<TimedPenaltyPhase, number> = {
  runUp: 1.4,
  kick: 0.35,
  flight: 0.65,
  reaction: 0.95,
  result: 1.2,
  closing: 0.35,
};

// After a hiccup (or a hidden tab) the animations continue from where they were instead of jumping.
export const LONGEST_FRAME_SECONDS = 0.1;

export type PenaltySequence = {
  phase: PenaltyPhase;
  // Since this phase started, in the time of the animations: slow frames make it slower than a real clock.
  phaseSeconds: number;
  // Set once: choosing locks the input.
  kickTypeId: string | null;
  outcome: PenaltyOutcome | null;
  isFinished: boolean;
};

export type PenaltySequenceEvent =
  | { type: "sceneReady" }
  // The 3D models could not be downloaded.
  | { type: "sceneFailed" }
  | { type: "kickChosen"; kickTypeId: string }
  | { type: "resultReceived"; outcome: PenaltyOutcome }
  | { type: "timePassed"; seconds: number }
  // There is no result: the request failed, or it took too long (see penaltyResultDeadline.ts).
  | { type: "resultFailed" }
  | { type: "resultTimedOut" }
  // Only before the choice, which commits the kick, or after a failure.
  | { type: "closeRequested" };

export const INITIAL_PENALTY_SEQUENCE: PenaltySequence = {
  phase: "idle",
  phaseSeconds: 0,
  kickTypeId: null,
  outcome: null,
  isFinished: false,
};

export function isTimedPhase(phase: PenaltyPhase): phase is TimedPenaltyPhase {
  return phase !== "idle" && phase !== "choosing" && phase !== "failed";
}

function isResultPending({ phase, kickTypeId }: PenaltySequence): boolean {
  return phase === "choosing" && kickTypeId !== null;
}

export function canClosePenalty({ phase, kickTypeId }: PenaltySequence): boolean {
  return phase === "idle" || phase === "failed" || (phase === "choosing" && kickTypeId === null);
}

function startPhase(sequence: PenaltySequence, phase: PenaltyPhase): PenaltySequence {
  return { ...sequence, phase, phaseSeconds: 0 };
}

function passTime(sequence: PenaltySequence, seconds: number): PenaltySequence {
  let { phase, phaseSeconds } = sequence;
  phaseSeconds += seconds;
  while (isTimedPhase(phase) && phaseSeconds >= PENALTY_PHASE_SECONDS[phase]) {
    const nextPhase: TimedPenaltyPhase | undefined = TIMED_PENALTY_PHASES[TIMED_PENALTY_PHASES.indexOf(phase) + 1];
    if (!nextPhase) return { ...sequence, phase, phaseSeconds: PENALTY_PHASE_SECONDS[phase], isFinished: true };
    phaseSeconds -= PENALTY_PHASE_SECONDS[phase];
    phase = nextPhase;
  }
  return { ...sequence, phase, phaseSeconds };
}

/** Events that do not belong to the current phase change nothing. */
export function advancePenaltySequence(sequence: PenaltySequence, event: PenaltySequenceEvent): PenaltySequence {
  const { phase, kickTypeId } = sequence;
  switch (event.type) {
  case "sceneReady":
    return phase === "idle" ? startPhase(sequence, "choosing") : sequence;
  case "sceneFailed":
    return phase === "idle" ? startPhase(sequence, "failed") : sequence;
  case "kickChosen":
    return phase === "choosing" && kickTypeId === null ? { ...sequence, kickTypeId: event.kickTypeId } : sequence;
  case "resultReceived":
    return isResultPending(sequence) ? { ...startPhase(sequence, "runUp"), outcome: event.outcome } : sequence;
  case "timePassed":
    return sequence.isFinished ? sequence : passTime(sequence, event.seconds);
  case "resultFailed":
  case "resultTimedOut":
    return isResultPending(sequence) ? startPhase(sequence, "failed") : sequence;
  case "closeRequested":
    return canClosePenalty(sequence) ? startPhase(sequence, "closing") : sequence;
  }
}

/** Seconds since a phase started: negative before it, and it keeps counting during the phases after it. */
export function getSecondsSincePhase(sequence: PenaltySequence, phase: TimedPenaltyPhase): number {
  if (!isTimedPhase(sequence.phase) || sequence.outcome === null) return -Infinity;
  const getStart = (timedPhase: TimedPenaltyPhase) => TIMED_PENALTY_PHASES
    .slice(0, TIMED_PENALTY_PHASES.indexOf(timedPhase))
    .reduce((total, earlierPhase) => total + PENALTY_PHASE_SECONDS[earlierPhase], 0);
  return getStart(sequence.phase) + sequence.phaseSeconds - getStart(phase);
}
