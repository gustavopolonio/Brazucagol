import { getFeedbackMessage } from "../../lib/action-bar-messages.ts";
import type { ManualGoalActionType } from "../../lib/socket-events.ts";

export type KickCooldown = {
  /** The action was used, and its new cooldown was not loaded yet: the remaining time is still the one of the previous one. */
  isJustUsed: boolean;
  remainingSeconds: number;
};

/** What an open scene says while the player cannot choose, because another tab used the action. Null when he can. */
export function getKickCooldownText(actionType: ManualGoalActionType, { isJustUsed, remainingSeconds }: KickCooldown): string | null {
  if (isJustUsed) return "Aguarde para tentar de novo.";
  if (remainingSeconds <= 0) return null;
  return getFeedbackMessage({ actionType, outcome: { status: "cooldown", ttlRemainingSeconds: remainingSeconds } }).text;
}
