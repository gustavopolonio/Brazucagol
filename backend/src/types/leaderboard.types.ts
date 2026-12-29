/**
 * Entry of the snapshots cached in Redis and sent, as an array of the top 10 players, by the socket
 * events `leaderboard:hour_snapshot`, `leaderboard:season_snapshot` and `leaderboard:round_snapshot`.
 *
 * The optional fields are always filled when a snapshot is refreshed. They are only absent in
 * snapshots cached before these fields existed and in entries that are not sent to clients.
 */
export type LeaderboardEntry = {
  playerId: string;
  goals: number;
  /** DELETED_PLAYER_NAME when the player was deleted (null in snapshots cached before it was used). */
  playerName?: string | null;
  /** The club fields are null when the player has no club, the player was deleted or the club was deleted. */
  clubId?: string | null;
  clubName?: string | null;
  /** Also null when the club has no logo. */
  clubLogoUrl?: string | null;
};

export type LeaderboardSnapshot = LeaderboardEntry[];
