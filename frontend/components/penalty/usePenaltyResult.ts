import { getGameplayClient } from "@/lib/gameplay";
import { SERVER_URL } from "@/lib/server-url";

import { getForcedPenaltyOutcome } from "./penaltyDevelopmentOptions";
import { createServerPenaltyResultSource, type PenaltyResultSource } from "./penaltyResult";
import type { PenaltyOutcome } from "./penaltySequence";

const MOCK_LATENCY_MILLISECONDS = 150;
const MOCK_GOAL_CHANCE = 0.6;
const MOCK_SAVE_CHANCE = 0.25;

function drawMockOutcome(): PenaltyOutcome {
  const draw = Math.random();
  if (draw < MOCK_GOAL_CHANCE) return "goal";
  return draw < MOCK_GOAL_CHANCE + MOCK_SAVE_CHANCE ? "saved" : "missed";
}

export const mockResultSource: PenaltyResultSource = {
  hasOwnTimeLimit: false,
  requestResult: (actionType) => new Promise((resolve, reject) => {
    window.setTimeout(() => {
      const outcome = getForcedPenaltyOutcome(actionType) ?? drawMockOutcome();
      if (outcome === "timeout") return;
      if (outcome === "error") reject(new Error("Forced penalty error"));
      else resolve({ outcome });
    }, MOCK_LATENCY_MILLISECONDS);
  }),
};

const resultSource = SERVER_URL ? createServerPenaltyResultSource(getGameplayClient) : mockResultSource;

/** The server decides the result, or a mock when the app runs without one. The direction is not sent: it is only visual. */
export function usePenaltyResult(): PenaltyResultSource {
  return resultSource;
}
