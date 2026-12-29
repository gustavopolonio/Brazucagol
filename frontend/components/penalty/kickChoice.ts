import { getFeedbackMessage } from "../../lib/action-bar-messages.ts";
import type { ManualGoalActionType } from "../../lib/socket-events.ts";
import type { GameplayState } from "../../stores/gameplayStore.ts";

export type KickChoice = {
  /** Why the player cannot choose, because another tab used the action. Null when he can, or already did. */
  cooldownText: string | null;
  /** The buttons of the choice are disabled. */
  isLocked: boolean;
};

type KickChoiceInput = {
  hasChosen: boolean;
  isJustUsed: boolean;
  /** Until `getKickCooldownDeadline`. */
  remainingSeconds: number;
};

export function getKickCooldownDeadline(actionId: ManualGoalActionType, { cooldownDeadlines }: GameplayState): number | null {
  return cooldownDeadlines?.[actionId] ?? null;
}

/** Its new cooldown was not loaded yet: the deadline is still the one of the previous one. */
export function isKickJustUsed(actionId: ManualGoalActionType, { usedActionTypes }: GameplayState): boolean {
  return usedActionTypes.includes(actionId);
}

/** Whether the player of an open scene can choose. */
export function getKickChoice(actionId: ManualGoalActionType, { hasChosen, isJustUsed, remainingSeconds }: KickChoiceInput): KickChoice {
  // After the choice, the answer of this attempt says everything.
  if (hasChosen) return { cooldownText: null, isLocked: true };
  if (isJustUsed) return { cooldownText: "Aguarde para tentar de novo.", isLocked: true };
  if (remainingSeconds <= 0) return { cooldownText: null, isLocked: false };
  const { text } = getFeedbackMessage({ actionType: actionId, outcome: { status: "cooldown", ttlRemainingSeconds: remainingSeconds } });
  return { cooldownText: text, isLocked: true };
}
