import {
  INITIAL_REALTIME_STATE,
  useRealtimeStore,
  type LeaderboardPeriod,
  type RealtimeValue,
} from "../stores/realtimeStore.ts";
import { useSocketConnectionStore } from "../stores/socketConnectionStore.ts";
import type { GameSocketClient } from "./socket-client.ts";
import type { LeaderboardSnapshot } from "./socket-events.ts";

function markOutdated<Value>({ value }: RealtimeValue<Value>): RealtimeValue<Value> {
  return { isCurrent: false, value };
}

function saveLeaderboard(period: LeaderboardPeriod, value: LeaderboardSnapshot | null) {
  useRealtimeStore.setState(({ leaderboards }) => ({
    leaderboards: { ...leaderboards, [period]: { isCurrent: true, value } },
  }));
}

/**
 * Keeps the realtime store equal to what the server broadcasts, until the returned function is called.
 * The listeners stay in the same socket when it reconnects, so they are added only once.
 */
export function startRealtimeSubscription(socketClient: Pick<GameSocketClient, "on">): () => void {
  // The server sends the hour leaderboard in every cycle, and then the season and the round ones only while a
  // match is in progress. So one that is missing between two hour leaderboards is no longer sent.
  let hasHourLeaderboard = false;
  let periodsSinceHourLeaderboard = new Set<LeaderboardPeriod>();

  function handleLeaderboard(period: LeaderboardPeriod, snapshot: LeaderboardSnapshot) {
    if (period === "hour") {
      for (const optionalPeriod of ["round", "season"] as const) {
        if (hasHourLeaderboard && !periodsSinceHourLeaderboard.has(optionalPeriod)) {
          saveLeaderboard(optionalPeriod, null);
        }
      }

      hasHourLeaderboard = true;
      periodsSinceHourLeaderboard = new Set();
    } else {
      periodsSinceHourLeaderboard.add(period);
    }

    saveLeaderboard(period, snapshot);
    useRealtimeStore.setState({ leaderboardsUpdatedTimestamp: Date.now() });
  }

  function handleConnectionEnd() {
    hasHourLeaderboard = false;
    periodsSinceHourLeaderboard = new Set();
    useRealtimeStore.setState(({ leaderboards, onlinePlayersCount }) => ({
      leaderboards: {
        hour: markOutdated(leaderboards.hour),
        round: markOutdated(leaderboards.round),
        season: markOutdated(leaderboards.season),
      },
      onlinePlayersCount: markOutdated(onlinePlayersCount),
    }));
  }

  const removeListeners = [
    socketClient.on("online_players_count", ({ count }) => {
      useRealtimeStore.setState({ onlinePlayersCount: { isCurrent: true, value: count } });
    }),
    socketClient.on("leaderboard:hour_snapshot", (snapshot) => handleLeaderboard("hour", snapshot)),
    socketClient.on("leaderboard:season_snapshot", (snapshot) => handleLeaderboard("season", snapshot)),
    socketClient.on("leaderboard:round_snapshot", (snapshot) => handleLeaderboard("round", snapshot)),
    useSocketConnectionStore.subscribe(({ status }, previousConnection) => {
      if (previousConnection.status === "connected" && status !== "connected") {
        handleConnectionEnd();
      }
    }),
  ];

  return () => {
    for (const removeListener of removeListeners) {
      removeListener();
    }

    useRealtimeStore.setState(INITIAL_REALTIME_STATE);
  };
}
