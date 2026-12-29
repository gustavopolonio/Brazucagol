import { SERVER_URL } from "../../lib/server-url.ts";
import type { ManualGoalActionType } from "../../lib/socket-events.ts";
import type { PenaltyOutcome } from "./penaltySequence.ts";

// Only while developing on mock data; a production build and the real server ignore all of them:
//   ?penaltyOutcome=goal|saved|missed  always the same result
//   ?penaltyOutcome=error|timeout      the request fails, or never answers
//   ?penaltyReady                      the penalty starts available, without waiting for the mock cooldown
//   ?freeKickOutcome=...  ?freeKickReady  the same for the free kick
const OPTION_NAMES: Partial<Record<ManualGoalActionType, { outcome: string; ready: string }>> = {
  penalty: { outcome: "penaltyOutcome", ready: "penaltyReady" },
  free_kick: { outcome: "freeKickOutcome", ready: "freeKickReady" },
};
export type ForcedPenaltyOutcome = PenaltyOutcome | "error" | "timeout";
const FORCED_OUTCOMES: readonly ForcedPenaltyOutcome[] = ["goal", "saved", "missed", "error", "timeout"];

function readDevelopmentOption(name: string | undefined): string | null {
  if (name === undefined || process.env.NODE_ENV === "production" || SERVER_URL || typeof window === "undefined") return null;
  return new URLSearchParams(window.location.search).get(name);
}

export function getForcedPenaltyOutcome(actionType: ManualGoalActionType): ForcedPenaltyOutcome | null {
  const wantedOutcome = readDevelopmentOption(OPTION_NAMES[actionType]?.outcome);
  return FORCED_OUTCOMES.find((outcome) => outcome === wantedOutcome) ?? null;
}

export function isKickForcedReady(actionType: ManualGoalActionType): boolean {
  return readDevelopmentOption(OPTION_NAMES[actionType]?.ready) !== null;
}
