import { getFeedbackMessage } from "../../lib/action-bar-messages.ts";
import type { GameplayState } from "../../stores/gameplayStore.ts";
import type { KickActionId } from "./penaltyKickTypes.ts";

export type KickChoice = {
  /** Why the player cannot choose, because another tab used the action. Null when he can, or already did. */
  cooldownText: string | null;
  /** The direction buttons are disabled. */
  isLocked: boolean;
};

export function getKickCooldownDeadline(actionId: KickActionId, { cooldownDeadlines }: GameplayState): number | null {
  return cooldownDeadlines?.[actionId] ?? null;
}

function getCooldownText(actionId: KickActionId, { usedActionTypes }: GameplayState, remainingSeconds: number): string | null {
  // The new cooldown was not loaded yet: the remaining time is still the one of the previous one.
  if (usedActionTypes.includes(actionId)) return "Aguarde para tentar de novo.";
  if (remainingSeconds <= 0) return null;
  return getFeedbackMessage({ actionType: actionId, outcome: { status: "cooldown", ttlRemainingSeconds: remainingSeconds } }).text;
}

/** Whether the player of an open scene can choose. `remainingSeconds` are the ones until `getKickCooldownDeadline`. */
export function getKickChoice(
  actionId: KickActionId,
  gameplay: GameplayState,
  { hasChosen, remainingSeconds }: { hasChosen: boolean; remainingSeconds: number },
): KickChoice {
  // After the choice, the answer of this attempt says everything.
  const cooldownText = hasChosen ? null : getCooldownText(actionId, gameplay, remainingSeconds);
  return { cooldownText, isLocked: hasChosen || cooldownText !== null };
}
