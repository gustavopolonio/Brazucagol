import { getFeedbackMessage } from "../../lib/action-bar-messages.ts";
import type { GameplayClient } from "../../lib/gameplay-client.ts";
import type { ManualGoalActionType } from "../../lib/socket-events.ts";
import type { GoalAttemptOutcome } from "../../stores/gameplayStore.ts";
import type { PenaltyOutcome } from "./penaltySequence.ts";

/** Without an outcome there is no kick. `failureText` says why, or is null for the neutral text of the scene. */
export type PenaltyResult = { outcome: PenaltyOutcome } | { outcome: null; failureText: string | null };

/** The same for every action that has a scene: the action type says which one the player is taking. */
export type PenaltyResultSource = {
  // Rejects when there is no result.
  requestResult: (actionType: ManualGoalActionType) => Promise<PenaltyResult>;
  // It always answers by itself in eight seconds. Otherwise the scene stops waiting (penaltyResultDeadline.ts).
  hasOwnTimeLimit: boolean;
};

const SAVED_CHANCE_WITHOUT_GOAL = 0.6;

/** The server only says goal or no goal. Whether he saves it or it goes wide is only how the scene shows a no goal. */
export function getPenaltyResult(actionType: ManualGoalActionType, attemptOutcome: GoalAttemptOutcome, draw: number): PenaltyResult {
  switch (attemptOutcome.status) {
  case "scored":
    return { outcome: "goal" };
  case "missed":
    return { outcome: draw < SAVED_CHANCE_WITHOUT_GOAL ? "saved" : "missed" };
  case "cooldown":
  case "cooldown_unavailable":
  case "match_not_in_progress":
  case "offline":
    return { outcome: null, failureText: getFeedbackMessage({ actionType, outcome: attemptOutcome }).text };
  case "connection_lost":
  case "error":
  case "not_sent":
  case "timeout":
    return { outcome: null, failureText: null };
  }
}

/**
 * The result comes from the server, through the only gameplay client of the app: it also updates the action bar, limits
 * the time and shows in the bar a result that arrives after it.
 *
 * The server sends the results to all the tabs of the player (except "error"), without saying which one asked:
 * - A goal or a miss says its action, so the one of another action is never shown here.
 * - The same action in two tabs at the same moment: the server accepts only one, and both scenes show that result. It is a
 *   real result of this player, and nothing is counted twice.
 * - The other results do not say their action, so one of another tab can end this wait. They never show a kick, and the real
 *   result of this one then arrives late: in the bar.
 */
export function createServerPenaltyResultSource(getGameplayClient: () => Pick<GameplayClient, "attemptGoal"> | null): PenaltyResultSource {
  return {
    hasOwnTimeLimit: true,
    requestResult: async (actionType) => {
      const attemptOutcome = await getGameplayClient()?.attemptGoal(actionType, { isShownByCaller: true });
      return getPenaltyResult(actionType, attemptOutcome ?? { status: "not_sent" }, Math.random());
    },
  };
}
