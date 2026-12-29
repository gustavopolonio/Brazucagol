import type { KickActionId } from "./penaltyKickTypes.ts";
import type { PenaltyOutcome } from "./penaltySequence.ts";

// Only while developing; a production build ignores all of them:
//   ?penaltyOutcome=goal|saved|missed  always the same result
//   ?penaltyOutcome=error|timeout      the request fails, or never answers
//   ?penaltyReady                      the penalty starts available, without waiting for the mock cooldown
//   ?freeKickOutcome=...  ?freeKickReady  the same for the free kick
const OPTION_NAMES: Record<KickActionId, { outcome: string; ready: string }> = {
  penalty: { outcome: "penaltyOutcome", ready: "penaltyReady" },
  free_kick: { outcome: "freeKickOutcome", ready: "freeKickReady" },
};
export type ForcedPenaltyOutcome = PenaltyOutcome | "error" | "timeout";
const FORCED_OUTCOMES: readonly ForcedPenaltyOutcome[] = ["goal", "saved", "missed", "error", "timeout"];

function readDevelopmentOption(name: string): string | null {
  if (process.env.NODE_ENV === "production" || typeof window === "undefined") return null;
  return new URLSearchParams(window.location.search).get(name);
}

export function getForcedPenaltyOutcome(actionId: KickActionId): ForcedPenaltyOutcome | null {
  const wantedOutcome = readDevelopmentOption(OPTION_NAMES[actionId].outcome);
  return FORCED_OUTCOMES.find((outcome) => outcome === wantedOutcome) ?? null;
}

export function isKickForcedReady(actionId: KickActionId): boolean {
  return readDevelopmentOption(OPTION_NAMES[actionId].ready) !== null;
}
