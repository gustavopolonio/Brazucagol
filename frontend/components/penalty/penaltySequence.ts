export type PenaltyOutcome = "goal" | "saved" | "missed";

// "idle" lasts until the scene is loaded and "choosing" until the player chose and the result arrived.
export type PenaltyPhase = "idle" | "choosing" | "runUp" | "kick" | "flight" | "reaction" | "result" | "closing";
export type TimedPenaltyPhase = Exclude<PenaltyPhase, "idle" | "choosing">;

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

export type PenaltySequence = {
  phase: PenaltyPhase;
  // Since this phase started.
  phaseSeconds: number;
  // Set once: choosing locks the input.
  kickTypeId: string | null;
  outcome: PenaltyOutcome | null;
  isFinished: boolean;
};

export type PenaltySequenceEvent =
  | { type: "sceneReady" }
  | { type: "kickChosen"; kickTypeId: string }
  | { type: "resultReceived"; outcome: PenaltyOutcome }
  | { type: "timePassed"; seconds: number }
  // The player gave up before the kick, or the result never came.
  | { type: "cancelled" };

export const INITIAL_PENALTY_SEQUENCE: PenaltySequence = {
  phase: "idle",
  phaseSeconds: 0,
  kickTypeId: null,
  outcome: null,
  isFinished: false,
};

export function isTimedPhase(phase: PenaltyPhase): phase is TimedPenaltyPhase {
  return phase !== "idle" && phase !== "choosing";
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
  case "kickChosen":
    return phase === "choosing" && kickTypeId === null ? { ...sequence, kickTypeId: event.kickTypeId } : sequence;
  case "resultReceived":
    return phase === "choosing" && kickTypeId !== null ? { ...startPhase(sequence, "runUp"), outcome: event.outcome } : sequence;
  case "timePassed":
    return sequence.isFinished ? sequence : passTime(sequence, event.seconds);
  case "cancelled":
    return isTimedPhase(phase) ? sequence : startPhase(sequence, "closing");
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
