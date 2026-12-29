import { create } from "zustand";

import type { LeaderboardSnapshot } from "../lib/socket-events.ts";

/**
 * - `isCurrent: false`: not received since the socket connected. `value` is the last known one, if any.
 * - `isCurrent: true` with `value: null`: the server is not sending it, for example without a round in progress.
 * - `isLate`: not current, and the server had enough time to send it since the socket connected.
 */
export type RealtimeValue<Value> = {
  isCurrent: boolean;
  isLate?: boolean;
  value: Value | null;
};

export type LeaderboardPeriod = "hour" | "round" | "season";

export type RealtimeState = {
  leaderboards: Record<LeaderboardPeriod, RealtimeValue<LeaderboardSnapshot>>;
  /** When the last leaderboard arrived, in the clock of this device. */
  leaderboardsUpdatedTimestamp: number | null;
  onlinePlayersCount: RealtimeValue<number>;
};

const NOT_RECEIVED = { isCurrent: false, value: null };

export const INITIAL_REALTIME_STATE: RealtimeState = {
  leaderboards: { hour: NOT_RECEIVED, round: NOT_RECEIVED, season: NOT_RECEIVED },
  leaderboardsUpdatedTimestamp: null,
  onlinePlayersCount: NOT_RECEIVED,
};

/** Only `lib/realtime-subscription.ts` writes here. */
export const useRealtimeStore = create<RealtimeState>(() => INITIAL_REALTIME_STATE);
