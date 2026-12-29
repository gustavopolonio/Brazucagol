import { useGameplayStore } from "../stores/gameplayStore.ts";
import { INITIAL_PLAYER_PROFILE_STATE, usePlayerProfileStore } from "../stores/playerProfileStore.ts";
import { useSocketConnectionStore } from "../stores/socketConnectionStore.ts";
import type { PlayerProfile, PlayerProfileApi } from "./player-profile-api.ts";
import { getServerListFailure, type ServerListFailure } from "./server-list.ts";
import { createServerRefresher } from "./server-refresher.ts";
import type { GameSocketClient } from "./socket-client.ts";

/** The clock of this device can be ahead of the one of the server, which says if the VIP ended. */
const SHORTEST_VIP_REFRESH_MILLISECONDS = 30_000;
const LONGEST_VIP_REFRESH_MILLISECONDS = 60 * 60_000;

type CreatePlayerProfileClientOptions = {
  api: PlayerProfileApi;
  socketClient: Pick<GameSocketClient, "on">;
};

type StartOptions = {
  /** Called once for each request that the API answered with 401 or 403. Such a request is not repeated. */
  onSessionRefused: () => void;
};

/** When to ask again if the VIP is still active, or `null` without one. */
function getVipRefreshDelay({ isVipActive, vipExpiresAt }: PlayerProfile): number | null {
  if (!isVipActive || !vipExpiresAt) {
    return null;
  }

  return Math.min(
    LONGEST_VIP_REFRESH_MILLISECONDS,
    Math.max(SHORTEST_VIP_REFRESH_MILLISECONDS, vipExpiresAt.getTime() - Date.now()),
  );
}

/**
 * Keeps the profile of the logged in player in its store between `start()` and `stop()`. It is loaded again
 * after each goal, after the socket was disconnected, when the VIP ends and after a failure.
 */
export function createPlayerProfileClient({ api, socketClient }: CreatePlayerProfileClientOptions) {
  let handleSessionRefused = () => {};
  let removeListeners: (() => void) | null = null;

  const refresher = createServerRefresher({
    load: (): Promise<{ failure: ServerListFailure } | { profile: PlayerProfile }> =>
      api.getPlayerProfile().then(
        (profile) => ({ profile }),
        (error: unknown) => ({ failure: getServerListFailure(error, "Não foi possível carregar o seu jogador.") }),
      ),
    onLoaded: (result) => {
      if ("failure" in result) {
        usePlayerProfileStore.setState({ failure: result.failure });

        if (result.failure.isSessionRefused) {
          handleSessionRefused();
          return null;
        }

        return "retry";
      }

      const { profile } = result;

      usePlayerProfileStore.setState({ failure: null, profile });
      useGameplayStore.setState({ playerLevel: profile.level.id, totalGoals: profile.totalGoals });

      return getVipRefreshDelay(profile);
    },
  });

  function start({ onSessionRefused }: StartOptions): void {
    if (removeListeners) {
      return;
    }

    handleSessionRefused = onSessionRefused;

    // The results of the goals are not sent to a socket that is not connected.
    let hasMissedResults = false;

    const removeResultListener = socketClient.on("goal_result", ({ status }) => {
      if (status === "scored") {
        refresher.refresh();
      }
    });
    const removeConnectionListener = useSocketConnectionStore.subscribe(({ status }, previousConnection) => {
      if (previousConnection.status === "connected" && status !== "connected") {
        hasMissedResults = true;
      } else if (status === "connected" && hasMissedResults) {
        hasMissedResults = false;
        refresher.refresh();
      }
    });

    removeListeners = () => {
      removeResultListener();
      removeConnectionListener();
    };
    refresher.refresh();
  }

  function stop(): void {
    removeListeners?.();
    removeListeners = null;
    refresher.stop();
    // Another account may log in without a reload.
    usePlayerProfileStore.setState(INITIAL_PLAYER_PROFILE_STATE);
  }

  /** Loads it again and keeps the current one on the screen. Does nothing before `start()`. */
  function refresh(): void {
    if (removeListeners) {
      refresher.refresh();
    }
  }

  /** The same, for a player that asks for it after a failure. */
  function reload(): void {
    usePlayerProfileStore.setState({ failure: null });
    refresh();
  }

  return { refresh, reload, start, stop };
}

export type PlayerProfileClient = ReturnType<typeof createPlayerProfileClient>;
