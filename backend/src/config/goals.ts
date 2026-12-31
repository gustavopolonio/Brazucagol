import { type ManualGoalActionType } from "@/types/goal.types";

// Paid to the player for each goal. Auto goals (autoGoalWorker.ts) pay nothing.
export const COIN_REWARD_BY_ACTION: Record<ManualGoalActionType, number> = {
  penalty: 10,
  free_kick: 15,
  trail: 25,
};
