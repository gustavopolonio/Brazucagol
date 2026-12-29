import { create } from "zustand";

import type { PlayerProfile } from "../lib/player-profile-api.ts";
import type { ServerListFailure } from "../lib/server-list.ts";

export type PlayerProfileState = {
  /** Why the last request failed. The last known profile, if there is one, is kept. */
  failure: ServerListFailure | null;
  /** `null` until it is loaded. */
  profile: PlayerProfile | null;
};

export const INITIAL_PLAYER_PROFILE_STATE: PlayerProfileState = { failure: null, profile: null };

/** Only the player profile client writes here. */
export const usePlayerProfileStore = create<PlayerProfileState>(() => INITIAL_PLAYER_PROFILE_STATE);
