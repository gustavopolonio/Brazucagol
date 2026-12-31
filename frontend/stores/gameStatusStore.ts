import { create } from "zustand";

import type { GameStatus } from "../lib/game-status-api.ts";
import type { ServerListFailure } from "../lib/server-list.ts";

export type GameStatusState = {
  /** Why the last request failed. The last known status, if there is one, is kept. */
  failure: ServerListFailure | null;
  /** `null` until it is loaded. */
  gameStatus: GameStatus | null;
  /**
   * When the round ends or, if it is not in progress, when it starts. In the clock of this device, but counted from
   * the time of the server, so a wrong clock does not change how long is left. `null` without a round.
   */
  roundDeadline: number | null;
};

export const INITIAL_GAME_STATUS_STATE: GameStatusState = { failure: null, gameStatus: null, roundDeadline: null };

/** Only the game status client writes here. */
export const useGameStatusStore = create<GameStatusState>(() => INITIAL_GAME_STATUS_STATE);
