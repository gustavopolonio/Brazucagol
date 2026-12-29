import type { GameplayClient } from "../../lib/gameplay-client.ts";
import { getPenaltyResult, type PenaltyResult } from "../penalty/penaltyResult.ts";

export type TrailAnswer = {
  // The scene only looks at goal or no goal.
  result: PenaltyResult;
  // For when the scene was closed before it told the result.
  showInActionBar: () => void;
};

export type TrailResultSource = {
  // Rejects when there is no answer.
  requestResult: () => Promise<TrailAnswer>;
  // It always answers by itself in eight seconds. Otherwise the scene stops waiting.
  hasOwnTimeLimit: boolean;
};

/** The result comes from the server, like the ones of the kicks: see createServerPenaltyResultSource. */
export function createServerTrailResultSource(
  getGameplayClient: () => Pick<GameplayClient, "attemptGoal" | "showOutcome"> | null,
): TrailResultSource {
  return {
    hasOwnTimeLimit: true,
    requestResult: async () => {
      const gameplayClient = getGameplayClient();
      const attemptOutcome = (await gameplayClient?.attemptGoal("trail", { isShownByCaller: true })) ?? { status: "not_sent" as const };

      return {
        result: getPenaltyResult("trail", attemptOutcome, 0),
        showInActionBar: () => gameplayClient?.showOutcome("trail", attemptOutcome),
      };
    },
  };
}
