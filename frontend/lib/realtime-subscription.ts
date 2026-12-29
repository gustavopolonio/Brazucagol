import {
  INITIAL_REALTIME_STATE,
  useRealtimeStore,
  type LeaderboardPeriod,
  type RealtimeValue,
} from "../stores/realtimeStore.ts";
import { useSocketConnectionStore } from "../stores/socketConnectionStore.ts";
import type { GameSocketClient } from "./socket-client.ts";
import type { LeaderboardEntry, LeaderboardSnapshot } from "./socket-events.ts";

/**
 * How long a value can take after the socket connects, with the default intervals of the server and a margin.
 * Leaderboards: two cycles of 10 s, because only a complete one tells that there is no round in progress.
 * Online players count: one cycle of 60 s.
 */
const LEADERBOARDS_WAIT_MILLISECONDS = 25_000;
const ONLINE_PLAYERS_COUNT_WAIT_MILLISECONDS = 75_000;

function markOutdated<Value>({ value }: RealtimeValue<Value>): RealtimeValue<Value> {
  return { isCurrent: false, value };
}

function markLate<Value>(realtimeValue: RealtimeValue<Value>): RealtimeValue<Value> {
  return realtimeValue.isCurrent ? realtimeValue : { ...realtimeValue, isLate: true };
}

function isLeaderboardEntry(entry: unknown): entry is LeaderboardEntry {
  const { goals, playerId } = (entry ?? {}) as Partial<Record<keyof LeaderboardEntry, unknown>>;

  return typeof playerId === "string" && Number.isFinite(goals);
}

/** The server is not checked by the types: drops malformed entries. `null` when it is not even a list. */
function parseLeaderboard(snapshot: unknown): LeaderboardSnapshot | null {
  return Array.isArray(snapshot) ? snapshot.filter(isLeaderboardEntry) : null;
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

  let waitTimer: ReturnType<typeof setTimeout> | undefined;

  function handleLeaderboard(period: LeaderboardPeriod, snapshot: unknown) {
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

    const leaderboard = parseLeaderboard(snapshot);

    if (leaderboard) {
      saveLeaderboard(period, leaderboard);
      useRealtimeStore.setState({ leaderboardsUpdatedTimestamp: Date.now() });
    }
  }

  function stopWaiting() {
    clearTimeout(waitTimer);
  }

  function startWaiting() {
    stopWaiting();
    waitTimer = setTimeout(() => {
      useRealtimeStore.setState(({ leaderboards }) => ({
        leaderboards: {
          hour: markLate(leaderboards.hour),
          round: markLate(leaderboards.round),
          season: markLate(leaderboards.season),
        },
      }));

      waitTimer = setTimeout(() => {
        useRealtimeStore.setState(({ onlinePlayersCount }) => ({ onlinePlayersCount: markLate(onlinePlayersCount) }));
      }, ONLINE_PLAYERS_COUNT_WAIT_MILLISECONDS - LEADERBOARDS_WAIT_MILLISECONDS);
    }, LEADERBOARDS_WAIT_MILLISECONDS);
  }

  function handleConnectionEnd() {
    stopWaiting();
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
      } else if (previousConnection.status !== "connected" && status === "connected") {
        startWaiting();
      }
    }),
  ];

  if (useSocketConnectionStore.getState().status === "connected") {
    startWaiting();
  }

  return () => {
    stopWaiting();

    for (const removeListener of removeListeners) {
      removeListener();
    }

    useRealtimeStore.setState(INITIAL_REALTIME_STATE);
  };
}
