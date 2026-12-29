/**
 * Events of the game socket. They mirror the backend by hand, so that no backend code enters the bundle:
 * `backend/src/types/goal.types.ts`, `backend/src/services/goalScoringService.ts` (`GoalActionResult`),
 * `backend/src/sockets/handlers/gameplay.ts`, `backend/src/types/leaderboard.types.ts`,
 * `backend/src/types/news.types.ts`, `backend/src/services/notification.ts` and `backend/src/sockets/emitters/`.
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

/** The optional fields are missing in the snapshots that the server cached before they existed. */
export type LeaderboardEntry = {
  /** The club fields are null when the player has no club, or when the player or the club was deleted. */
  clubId?: string | null;
  /** Also null when the club has no logo. */
  clubLogoUrl?: string | null;
  clubName?: string | null;
  goals: number;
  playerId: string;
  /** Null when the player was deleted. */
  playerName?: string | null;
};

/** The first 10 players, from the most goals to the least. Empty when nobody scored in the period. */
export type LeaderboardSnapshot = LeaderboardEntry[];

export type OnlinePlayersCountPayload = {
  count: number;
};

export type NewsPublishedPayload = {
  id: string;
  publishedAt: string;
  summary: string | null;
  title: string;
};

export type PlayerNotificationPayload = {
  createdAt: string;
  id: string;
  /** Its fields depend on the type. */
  payload: Record<string, unknown>;
  readAt: string | null;
  type: string;
};

export type ServerToClientEvents = {
  goal_result: (result: GoalResult) => void;
  "leaderboard:hour_snapshot": (snapshot: LeaderboardSnapshot) => void;
  "leaderboard:round_snapshot": (snapshot: LeaderboardSnapshot) => void;
  "leaderboard:season_snapshot": (snapshot: LeaderboardSnapshot) => void;
  /** A post that was just published, by an admin or because its scheduled time arrived. */
  "news:published": (news: NewsPublishedPayload) => void;
  online_players_count: (payload: OnlinePlayersCountPayload) => void;
  "player:notification": (notification: PlayerNotificationPayload) => void;
};

export type ClientToServerEvents = {
  attempt_goal: (payload: AttemptGoalPayload) => void;
  heartbeat: () => void;
};
