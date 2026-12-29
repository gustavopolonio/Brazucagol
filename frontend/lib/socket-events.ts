/**
 * Events of the game socket. They mirror the backend by hand, so that no backend code enters the bundle:
 * `backend/src/types/goal.types.ts`, `backend/src/services/goalScoringService.ts` (`GoalActionResult`)
 * and `backend/src/sockets/handlers/gameplay.ts`.
 */
export type GoalActionType = "auto" | "penalty" | "free_kick" | "trail";

/** Auto goals are scored by the server: the player never attempts one. */
export type ManualGoalActionType = Exclude<GoalActionType, "auto">;

export type AttemptGoalPayload = {
  actionType: ManualGoalActionType;
  matchId: string;
};

type GoalAttemptResolved = {
  actionType: GoalActionType;
  awayGoals: number;
  effectiveTotalGoals: number;
  homeGoals: number;
  matchId: string;
  playerId: string;
  playerLevel: number;
};

export type GoalResult =
  | ({ status: "scored" } & GoalAttemptResolved)
  | ({ status: "missed" } & GoalAttemptResolved)
  | { status: "cooldown"; ttlRemainingSeconds: number }
  | { status: "cooldown_unavailable" }
  | { status: "match_not_in_progress" }
  // The server no longer considers the player online.
  | { status: "offline" }
  // The attempt failed: invalid payload or unexpected error.
  | { status: "error" };

export type ServerToClientEvents = {
  goal_result: (result: GoalResult) => void;
};

export type ClientToServerEvents = {
  attempt_goal: (payload: AttemptGoalPayload) => void;
  heartbeat: () => void;
};
