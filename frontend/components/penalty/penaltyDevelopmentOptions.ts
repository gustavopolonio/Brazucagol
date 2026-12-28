import type { PenaltyOutcome } from "./penaltySequence.ts";

// Only while developing; a production build ignores both:
//   ?penaltyOutcome=goal|saved|missed  always the same result
//   ?penaltyReady                      the penalty starts available, without waiting for the mock cooldown
const PENALTY_OUTCOMES: readonly PenaltyOutcome[] = ["goal", "saved", "missed"];

function readDevelopmentOption(name: string): string | null {
  if (process.env.NODE_ENV === "production" || typeof window === "undefined") return null;
  return new URLSearchParams(window.location.search).get(name);
}

export function getForcedPenaltyOutcome(): PenaltyOutcome | null {
  const wantedOutcome = readDevelopmentOption("penaltyOutcome");
  return PENALTY_OUTCOMES.find((outcome) => outcome === wantedOutcome) ?? null;
}

export function isPenaltyForcedReady(): boolean {
  return readDevelopmentOption("penaltyReady") !== null;
}
