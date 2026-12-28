import { getForcedPenaltyOutcome } from "./penaltyDevelopmentOptions";
import type { PenaltyOutcome } from "./penaltySequence";

export type PenaltyResult = { outcome: PenaltyOutcome };
// Rejects when there is no result: the scene then closes.
export type RequestPenaltyResult = () => Promise<PenaltyResult>;

const MOCK_LATENCY_MILLISECONDS = 150;
const MOCK_GOAL_CHANCE = 0.6;
const MOCK_SAVE_CHANCE = 0.25;

function drawMockOutcome(): PenaltyOutcome {
  const draw = Math.random();
  if (draw < MOCK_GOAL_CHANCE) return "goal";
  return draw < MOCK_GOAL_CHANCE + MOCK_SAVE_CHANCE ? "saved" : "missed";
}

const requestMockResult: RequestPenaltyResult = () => new Promise((resolve) => {
  window.setTimeout(() => resolve({ outcome: getForcedPenaltyOutcome() ?? drawMockOutcome() }), MOCK_LATENCY_MILLISECONDS);
});

/** MOCK: #108 replaces the body with the server's result. The direction is not sent because it is only visual. */
export function usePenaltyResult(): RequestPenaltyResult {
  return requestMockResult;
}
