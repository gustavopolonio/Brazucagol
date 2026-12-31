import { INITIAL_GAME_STATUS_STATE, useGameStatusStore } from "../stores/gameStatusStore.ts";
import { useSocketConnectionStore } from "../stores/socketConnectionStore.ts";
import type { GameStatus, GameStatusApi } from "./game-status-api.ts";
import { startItemsRefresh } from "./items-refresh.ts";
import { getServerListFailure, type ServerListFailure } from "./server-list.ts";
import { createServerRefresher } from "./server-refresher.ts";

/** A round does not change exactly at its time, but when a worker of the server sees it (every 30 s by default). */
const LATE_ROUND_REFRESH_MILLISECONDS = 10_000;
const ROUND_CHANGE_MARGIN_MILLISECONDS = 1_000;
/** `setTimeout` cannot wait for more than 24 days. */
const LONGEST_REFRESH_MILLISECONDS = 60 * 60_000;

type StartOptions = {
  /** Called once for each request that the API answered with 401 or 403. Such a request is not repeated. */
  onSessionRefused: () => void;
};

/** How long the round has until it ends or starts. Only the dates of the server are compared. */
function getRemainingMilliseconds({ round, serverTime }: GameStatus): number | null {
  if (!round) {
    return null;
  }

  return Date.parse(round.status === "in_progress" ? round.endsAt : round.startsAt) - Date.parse(serverTime);
}

function getRefreshDelay(remainingMilliseconds: number | null): number | null {
  if (remainingMilliseconds === null) {
    return null;
  }

  return remainingMilliseconds > 0
    ? Math.min(LONGEST_REFRESH_MILLISECONDS, remainingMilliseconds + ROUND_CHANGE_MARGIN_MILLISECONDS)
    : LATE_ROUND_REFRESH_MILLISECONDS;
}

/**
 * Keeps the season, the round and its clock in their store between `start()` and `stop()`. No event of the socket
 * tells that a round changed, so the status is loaded again when the time of the round is over, once a minute while
 * the tab is visible (an admin can also change the calendar), after a reconnection and after a failure.
 */
export function createGameStatusClient({ api }: { api: GameStatusApi }) {
  let handleSessionRefused = () => {};
  let removeListeners: (() => void) | null = null;

  const refresher = createServerRefresher({
    load: (): Promise<{ failure: ServerListFailure } | { gameStatus: GameStatus }> =>
      api.getGameStatus().then(
        (gameStatus) => ({ gameStatus }),
        (error: unknown) => ({ failure: getServerListFailure(error, "Não foi possível carregar a rodada.") }),
      ),
    onLoaded: (result) => {
      if ("failure" in result) {
        useGameStatusStore.setState({ failure: result.failure });

        if (result.failure.isSessionRefused) {
          handleSessionRefused();
          return null;
        }

        return "retry";
      }

      const { gameStatus } = result;
      const remainingMilliseconds = getRemainingMilliseconds(gameStatus);

      useGameStatusStore.setState({
        failure: null,
        gameStatus,
        roundDeadline: remainingMilliseconds === null ? null : Date.now() + remainingMilliseconds,
      });

      return getRefreshDelay(remainingMilliseconds);
    },
  });

  function start({ onSessionRefused }: StartOptions): void {
    if (removeListeners) {
      return;
    }

    handleSessionRefused = onSessionRefused;

    const stopMinuteRefresh = startItemsRefresh(refresher.refresh);
    const removeConnectionListener = useSocketConnectionStore.subscribe(({ status }, previousConnection) => {
      if (status === "connected" && previousConnection.status !== "connected") {
        refresher.refresh();
      }
    });

    removeListeners = () => {
      stopMinuteRefresh();
      removeConnectionListener();
    };
    refresher.refresh();
  }

  function stop(): void {
    removeListeners?.();
    removeListeners = null;
    refresher.stop();
    useGameStatusStore.setState(INITIAL_GAME_STATUS_STATE);
  }

  /** Loads it again for a player that asks for it after a failure. Does nothing before `start()`. */
  function reload(): void {
    if (removeListeners) {
      useGameStatusStore.setState({ failure: null });
      refresher.refresh();
    }
  }

  return { reload, start, stop };
}

export type GameStatusClient = ReturnType<typeof createGameStatusClient>;
