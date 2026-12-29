import { useRemainingSeconds } from "@/components/layout/useRemainingSeconds";
import { useGameplayStore } from "@/stores/gameplayStore";

import { getKickChoice, getKickCooldownDeadline, isKickJustUsed, type KickChoice } from "./kickChoice";
import type { KickActionId } from "./penaltyKickTypes";

/** On mock data no cooldown ever locks it, because nothing fills the store. */
export function useKickChoice(actionId: KickActionId, hasChosen: boolean): KickChoice {
  const cooldownDeadline = useGameplayStore((gameplay) => getKickCooldownDeadline(actionId, gameplay));
  const isJustUsed = useGameplayStore((gameplay) => isKickJustUsed(actionId, gameplay));
  const remainingSeconds = useRemainingSeconds(cooldownDeadline);

  return getKickChoice(actionId, { hasChosen, isJustUsed, remainingSeconds });
}
