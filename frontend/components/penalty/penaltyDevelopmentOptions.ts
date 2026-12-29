import { SERVER_URL } from "../../lib/server-url.ts";
import type { ManualGoalActionType } from "../../lib/socket-events.ts";
import type { FreeKickSide } from "./freeKickPlace.ts";
import type { PenaltyOutcome } from "./penaltySequence.ts";

// Only while developing on mock data; a production build and the real server ignore all of them:
//   ?penaltyOutcome=goal|saved|missed  always the same result
//   ?penaltyOutcome=error|timeout      the request fails, or never answers
//   ?penaltyReady                      the penalty starts available, without waiting for the mock cooldown
//   ?freeKickOutcome=...  ?freeKickReady  the same for the free kick
//   ?trailOutcome=goal|missed|error|timeout  ?trailReady  the same for the trail
//   ?freeKickPlace=left|center|right   the free kick is taken from the farthest angle of that side, or in front of the goal;
//                                      the distance stays random. A left-footed kicker gets the mirror: left is on his right
const OPTION_NAMES: Record<ManualGoalActionType, { outcome: string; ready: string }> = {
  penalty: { outcome: "penaltyOutcome", ready: "penaltyReady" },
  free_kick: { outcome: "freeKickOutcome", ready: "freeKickReady" },
  trail: { outcome: "trailOutcome", ready: "trailReady" },
};
export type ForcedPenaltyOutcome = PenaltyOutcome | "error" | "timeout";
const FORCED_OUTCOMES: readonly ForcedPenaltyOutcome[] = ["goal", "saved", "missed", "error", "timeout"];
const FREE_KICK_SIDES: readonly FreeKickSide[] = ["left", "center", "right"];

function readDevelopmentOption(name: string): string | null {
  if (process.env.NODE_ENV === "production" || SERVER_URL || typeof window === "undefined") return null;
  return new URLSearchParams(window.location.search).get(name);
}

export function getForcedPenaltyOutcome(actionType: ManualGoalActionType): ForcedPenaltyOutcome | null {
  const wantedOutcome = readDevelopmentOption(OPTION_NAMES[actionType].outcome);
  return FORCED_OUTCOMES.find((outcome) => outcome === wantedOutcome) ?? null;
}

export function isKickForcedReady(actionType: ManualGoalActionType): boolean {
  return readDevelopmentOption(OPTION_NAMES[actionType].ready) !== null;
}

export function getForcedFreeKickSide(): FreeKickSide | null {
  const wantedSide = readDevelopmentOption("freeKickPlace");
  return FREE_KICK_SIDES.find((side) => side === wantedSide) ?? null;
}
