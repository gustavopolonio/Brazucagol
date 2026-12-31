export type GoalActionType = "auto" | "penalty" | "free_kick" | "trail";
export type ManualGoalActionType = Exclude<GoalActionType, "auto">;
