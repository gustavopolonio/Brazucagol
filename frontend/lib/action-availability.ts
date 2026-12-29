import type { GameplayState } from "../stores/gameplayStore.ts";
import type { SocketConnectionStatus } from "../stores/socketConnectionStore.ts";
import type { GoalActionType } from "./socket-events.ts";

/**
 * - `normal`: ready, or counting down its cooldown.
 * - `waiting`: waiting for the server.
 * - `inactive`: the player is not in play.
 */
export type ActionAppearance = "inactive" | "normal" | "waiting";

export type ActionAvailability = {
  appearance: ActionAppearance;
  /** Does not include the cooldown, which ends by itself. */
  isBlocked: boolean;
};

export function isPlayerInMatch({ currentMatch, isAutoGoalActive }: GameplayState): boolean {
  return isAutoGoalActive && currentMatch?.status === "in_progress";
}

export function getActionAvailability(
  actionType: GoalActionType,
  gameplay: GameplayState,
  connectionStatus: SocketConnectionStatus,
): ActionAvailability {
  const isCurrent = connectionStatus === "connected" && gameplay.isCooldownCurrent;

  if (actionType === "auto") {
    return { appearance: isCurrent && gameplay.isAutoGoalActive ? "normal" : "inactive", isBlocked: true };
  }

  if (!isCurrent || !isPlayerInMatch(gameplay)) {
    return { appearance: "inactive", isBlocked: true };
  }

  const isWaiting =
    gameplay.pendingActionType === actionType ||
    gameplay.guardedActionType === actionType ||
    gameplay.usedActionTypes.includes(actionType);

  return {
    appearance: isWaiting ? "waiting" : "normal",
    // One attempt at a time: some answers of the server do not say which action they are about.
    isBlocked: isWaiting || gameplay.pendingActionType !== null,
  };
}
