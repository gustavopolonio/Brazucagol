import { useRemainingSeconds } from "@/components/layout/useRemainingSeconds";
import { useGameplayStore } from "@/stores/gameplayStore";

import { getKickCooldownText } from "./kickCooldown";
import type { KickActionId } from "./penaltyKickTypes";

/** Always null on mock data, where nothing fills the store. */
export function useKickCooldownText(actionId: KickActionId): string | null {
  const isJustUsed = useGameplayStore((state) => state.usedActionTypes.includes(actionId));
  const remainingSeconds = useRemainingSeconds(useGameplayStore((state) => state.cooldownDeadlines?.[actionId] ?? null));

  return getKickCooldownText(actionId, { isJustUsed, remainingSeconds });
}
