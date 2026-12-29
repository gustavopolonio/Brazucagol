import type { FieldPoint, GoalPoint } from "./penaltyField.ts";
import type { KickActionId } from "./penaltyKickTypes.ts";

export type PenaltyOutcome = "goal" | "saved" | "missed";

// "idle" lasts until the scene is loaded, "choosing" until the player chose and the result arrived, and "failed" (there was
// no scene or no result) until the player closes it.
// The run-up only starts with the result. Until then the kicker waits with the chosen button lit: an answer without a kick
// (cooldown, offline...) never stops him in the middle of the run, and a fast one adds almost nothing to the five seconds.
export type PenaltyPhase = "idle" | "choosing" | "failed" | "kick" | "flight" | "reaction" | "result" | "closing";
export type TimedPenaltyPhase = Exclude<PenaltyPhase, "idle" | "choosing" | "failed">;

export const TIMED_PENALTY_PHASES: readonly TimedPenaltyPhase[] = ["kick", "flight", "reaction", "result", "closing"];

// Seconds. The ball reaches the goal when "flight" ends. "kick", the run-up included, ends when the foot meets the ball:
// its clip says when (see KickMoments).
export const PENALTY_PHASE_SECONDS: Record<Exclude<TimedPenaltyPhase, "kick">, number> = {
  flight: 0.65,
  reaction: 1.1,
  result: 1.6,
  closing: 0.35,
};

// "kick" and "flight" are only for when there is no scene: with one, KickMoments has them.
const ACTION_PHASE_SECONDS: Record<KickActionId, Record<TimedPenaltyPhase, number>> = {
  penalty: { kick: 1.2, ...PENALTY_PHASE_SECONDS },
  // Its run-up and its flight are longer, so the result is shown for less time.
  free_kick: { ...PENALTY_PHASE_SECONDS, kick: 1.4, flight: 0.9, result: 1.25 },
};

/** The way of the ball from its spot to the goal. */
export type BallFlight = {
  seconds: number;
  // Where it crosses the goal line when it is a goal, and when the player misses.
  target: GoalPoint;
  missedTarget: GoalPoint & { hitsPost: boolean };
  // How far it leaves the straight line in the middle of the flight, and how many times it turns per second.
  curve: { sideways: number; upwards: number; turnsPerSecond: number };
};

/** What the clips of a kick type, and its entry, say about it. */
export type KickMoments = {
  // From the start of the kick until the foot meets the ball.
  contactSeconds: number;
  // Where the gloves close around the ball when he saves.
  savePlace: FieldPoint;
  flight: BallFlight;
};

// After a hiccup (or a hidden tab) the animations continue from where they were instead of jumping.
export const LONGEST_FRAME_SECONDS = 0.1;

export type PenaltySequence = {
  // The free kick goes through the same phases.
  actionId: KickActionId;
  phase: PenaltyPhase;
  // Since this phase started, in the time of the animations: slow frames make it slower than a real clock.
  phaseSeconds: number;
  // Set once: choosing locks the input.
  kickTypeId: string | null;
  outcome: PenaltyOutcome | null;
  // Why there is no kick, when "failed" has a better text than the neutral one.
  failureText: string | null;
  // By the id of the kick type.
  kickMoments: Record<string, KickMoments>;
  isFinished: boolean;
};

export type PenaltySequenceEvent =
  | { type: "sceneReady"; kickMoments: Record<string, KickMoments> }
  // The 3D models could not be downloaded.
  | { type: "sceneFailed" }
  | { type: "kickChosen"; kickTypeId: string }
  | { type: "resultReceived"; outcome: PenaltyOutcome }
  | { type: "timePassed"; seconds: number }
  // There is no result: the request failed, or it took too long (see penaltyResultDeadline.ts).
  | { type: "resultFailed"; failureText?: string | null }
  | { type: "resultTimedOut" }
  // Only before the choice, which commits the kick, or after a failure.
  | { type: "closeRequested" };

export const INITIAL_PENALTY_SEQUENCE: PenaltySequence = {
  actionId: "penalty",
  phase: "idle",
  phaseSeconds: 0,
  kickTypeId: null,
  outcome: null,
  failureText: null,
  kickMoments: {},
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

/** Without WebGL there are no clips and nobody sees the ball: then it is null, but the sequence still lasts as long. */
export function getKickMoments({ kickTypeId, kickMoments }: PenaltySequence): KickMoments | null {
  return (kickTypeId === null ? null : kickMoments[kickTypeId]) ?? null;
}

export function getPhaseDuration(sequence: PenaltySequence, phase: TimedPenaltyPhase): number {
  const kickMoments = getKickMoments(sequence);
  if (kickMoments && phase === "kick") return kickMoments.contactSeconds;
  if (kickMoments && phase === "flight") return kickMoments.flight.seconds;
  return ACTION_PHASE_SECONDS[sequence.actionId][phase];
}

function passTime(sequence: PenaltySequence, seconds: number): PenaltySequence {
  let { phase, phaseSeconds } = sequence;
  phaseSeconds += seconds;
  while (isTimedPhase(phase)) {
    const phaseDuration = getPhaseDuration(sequence, phase);
    if (phaseSeconds < phaseDuration) break;
    const nextPhase: TimedPenaltyPhase | undefined = TIMED_PENALTY_PHASES[TIMED_PENALTY_PHASES.indexOf(phase) + 1];
    if (!nextPhase) return { ...sequence, phase, phaseSeconds: phaseDuration, isFinished: true };
    phaseSeconds -= phaseDuration;
    phase = nextPhase;
  }
  return { ...sequence, phase, phaseSeconds };
}

/** Events that do not belong to the current phase change nothing. */
export function advancePenaltySequence(sequence: PenaltySequence, event: PenaltySequenceEvent): PenaltySequence {
  const { phase, kickTypeId } = sequence;
  switch (event.type) {
  case "sceneReady":
    return phase === "idle" ? { ...startPhase(sequence, "choosing"), kickMoments: event.kickMoments } : sequence;
  case "sceneFailed":
    return phase === "idle" ? startPhase(sequence, "failed") : sequence;
  case "kickChosen":
    return phase === "choosing" && kickTypeId === null ? { ...sequence, kickTypeId: event.kickTypeId } : sequence;
  case "resultReceived":
    return isResultPending(sequence) ? { ...startPhase(sequence, "kick"), outcome: event.outcome } : sequence;
  case "timePassed":
    return sequence.isFinished ? sequence : passTime(sequence, event.seconds);
  case "resultFailed":
    return isResultPending(sequence) ? { ...startPhase(sequence, "failed"), failureText: event.failureText ?? null } : sequence;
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
    .reduce((total, earlierPhase) => total + getPhaseDuration(sequence, earlierPhase), 0);
  return getStart(sequence.phase) + sequence.phaseSeconds - getStart(phase);
}
