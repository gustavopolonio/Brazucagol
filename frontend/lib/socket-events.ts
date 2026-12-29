/**
 * Events of the game socket. They mirror the backend by hand, so that no backend code enters the bundle:
 * `backend/src/types/goal.types.ts`, `backend/src/services/goalScoringService.ts` (`GoalActionResult`),
 * `backend/src/sockets/handlers/gameplay.ts`, `backend/src/types/leaderboard.types.ts` and
 * `backend/src/sockets/emitters/`.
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

/** The server does not send the name or the club of the player. */
export type LeaderboardEntry = {
  goals: number;
  playerId: string;
};

/** The first 10 players, from the most goals to the least. Empty when nobody scored in the period. */
export type LeaderboardSnapshot = LeaderboardEntry[];

export type OnlinePlayersCountPayload = {
  count: number;
};

export type ServerToClientEvents = {
  goal_result: (result: GoalResult) => void;
  "leaderboard:hour_snapshot": (snapshot: LeaderboardSnapshot) => void;
  "leaderboard:round_snapshot": (snapshot: LeaderboardSnapshot) => void;
  "leaderboard:season_snapshot": (snapshot: LeaderboardSnapshot) => void;
  online_players_count: (payload: OnlinePlayersCountPayload) => void;
};

export type ClientToServerEvents = {
  attempt_goal: (payload: AttemptGoalPayload) => void;
  heartbeat: () => void;
};
