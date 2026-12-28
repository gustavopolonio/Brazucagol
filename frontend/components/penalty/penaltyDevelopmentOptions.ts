import type { PenaltyOutcome } from "./penaltySequence.ts";

// Only while developing; a production build ignores both:
//   ?penaltyOutcome=goal|saved|missed  always the same result
//   ?penaltyOutcome=error|timeout      the request fails, or never answers
//   ?penaltyReady                      the penalty starts available, without waiting for the mock cooldown
export type ForcedPenaltyOutcome = PenaltyOutcome | "error" | "timeout";
const FORCED_OUTCOMES: readonly ForcedPenaltyOutcome[] = ["goal", "saved", "missed", "error", "timeout"];

function readDevelopmentOption(name: string): string | null {
  if (process.env.NODE_ENV === "production" || typeof window === "undefined") return null;
  return new URLSearchParams(window.location.search).get(name);
}

export function getForcedPenaltyOutcome(): ForcedPenaltyOutcome | null {
  const wantedOutcome = readDevelopmentOption("penaltyOutcome");
  return FORCED_OUTCOMES.find((outcome) => outcome === wantedOutcome) ?? null;
}

export function isPenaltyForcedReady(): boolean {
  return readDevelopmentOption("penaltyReady") !== null;
}
