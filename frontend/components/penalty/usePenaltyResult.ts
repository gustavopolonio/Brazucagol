import { getGameplayClient } from "@/lib/gameplay";
import { SERVER_URL } from "@/lib/server-url";

import { getForcedPenaltyOutcome } from "./penaltyDevelopmentOptions";
import type { KickActionId } from "./penaltyKickTypes";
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

const mockResultSource: PenaltyResultSource = {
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

const serverResultSource = createServerPenaltyResultSource(getGameplayClient);

/**
 * The server decides the result of the penalty, or a mock when the app runs without one. The direction is not sent: it is
 * only visual.
 * MOCK: the free kick always draws its own result, even with a server, until #127.
 */
export function usePenaltyResult(actionId: KickActionId): PenaltyResultSource {
  return SERVER_URL && actionId === "penalty" ? serverResultSource : mockResultSource;
}
