import { useRemainingSeconds } from "@/components/layout/useRemainingSeconds";
import { useGameplayStore } from "@/stores/gameplayStore";

import { getKickChoice, getKickCooldownDeadline, type KickChoice } from "./kickChoice";
import type { KickActionId } from "./penaltyKickTypes";

/** On mock data no cooldown ever locks it, because nothing fills the store. */
export function useKickChoice(actionId: KickActionId, hasChosen: boolean): KickChoice {
  const gameplay = useGameplayStore();
  const remainingSeconds = useRemainingSeconds(getKickCooldownDeadline(actionId, gameplay));

  return getKickChoice(actionId, gameplay, { hasChosen, remainingSeconds });
}
