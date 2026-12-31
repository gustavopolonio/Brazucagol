import { INITIAL_GAMEPLAY_STATE, useGameplayStore, type GoalAttemptOutcome } from "../stores/gameplayStore.ts";
import { useSocketConnectionStore, type SocketConnectionStatus } from "../stores/socketConnectionStore.ts";
import { getActionAvailability } from "./action-availability.ts";
import type { CurrentMatch, GameplayApi, PlayerCooldowns } from "./gameplay-api.ts";
import { createServerRefresher } from "./server-refresher.ts";
import type { GameSocketClient } from "./socket-client.ts";
import type { GoalResult, ManualGoalActionType } from "./socket-events.ts";

export const GOAL_RESULT_TIMEOUT_MILLISECONDS = 8_000;
export const ATTEMPT_GUARD_MILLISECONDS = 1_500;
export const FEEDBACK_MILLISECONDS = 6_000;

const RESULT_DEADLINE_CHECK_MILLISECONDS = 250;
const NO_MATCH_REFRESH_MILLISECONDS = 60_000;

/** The server starts and finishes the matches some seconds after their time. */
const SHORTEST_MATCH_REFRESH_MILLISECONDS = 30_000;
const LONGEST_MATCH_REFRESH_MILLISECONDS = 60 * 60_000;

type PendingAttempt = {
  actionType: ManualGoalActionType;
  deadlineCheckTimer: ReturnType<typeof setInterval>;
  isShownByCaller: boolean;
  resolve: (outcome: GoalAttemptOutcome) => void;
};

type AttemptGoalOptions = {
  /** The caller shows the outcome, so the action bar does not. A result after the timeout is always for the bar. */
  isShownByCaller?: boolean;
};

type CreateGameplayClientOptions = {
  api: GameplayApi;
  socketClient: Pick<GameSocketClient, "connect" | "disconnect" | "emit" | "on">;
};

function getMatchRefreshDelay(match: CurrentMatch | null): number {
  if (!match) {
    return NO_MATCH_REFRESH_MILLISECONDS;
  }

  const nextChangeTimestamp = Date.parse(match.status === "in_progress" ? match.round.endsAt : match.round.startsAt);

  return Math.min(
    LONGEST_MATCH_REFRESH_MILLISECONDS,
    Math.max(SHORTEST_MATCH_REFRESH_MILLISECONDS, nextChangeTimestamp - Date.now()),
  );
}

/**
 * Keeps the gameplay store equal to the server between `start()` and `stop()`, and sends the attempts.
 * The server decides every result and every cooldown: here they are only read.
 */
export function createGameplayClient({ api, socketClient }: CreateGameplayClientOptions) {
  let pendingAttempt: PendingAttempt | null = null;
  // The last attempt of this tab that has no goal or miss yet. Its result may still arrive after the timeout.
  let unansweredActionType: ManualGoalActionType | null = null;
  let guardTimer: ReturnType<typeof setTimeout> | undefined;
  let feedbackTimer: ReturnType<typeof setTimeout> | undefined;
  let removeListeners: (() => void) | null = null;

  const cooldownsRefresher = createServerRefresher({ load: api.getCooldowns, onLoaded: saveCooldowns });
  const coinsRefresher = createServerRefresher({
    load: api.getCoins,
    onLoaded: (coins) => {
      useGameplayStore.setState({ coins });
      return null;
    },
  });
  const matchRefresher = createServerRefresher({
    load: api.getCurrentMatch,
    onLoaded: (currentMatch) => {
      useGameplayStore.setState({ currentMatch });
      return getMatchRefreshDelay(currentMatch);
    },
  });

  function saveCooldowns({ isAutoGoalActive, isVipActive, remainingMilliseconds }: PlayerCooldowns) {
    const now = Date.now();

    useGameplayStore.setState({
      cooldownDeadlines: {
        free_kick: now + remainingMilliseconds.free_kick,
        penalty: now + remainingMilliseconds.penalty,
        trail: now + remainingMilliseconds.trail,
      },
      isAutoGoalActive,
      isCooldownCurrent: true,
      isVipActive,
      usedActionTypes: [],
    });

    // The server is still putting the player in play, for example because the socket has just connected.
    return isAutoGoalActive ? null : ("retry" as const);
  }

  function showFeedback(actionType: ManualGoalActionType, outcome: GoalAttemptOutcome) {
    clearTimeout(feedbackTimer);
    useGameplayStore.setState({ feedback: { actionType, outcome } });
    feedbackTimer = setTimeout(() => useGameplayStore.setState({ feedback: null }), FEEDBACK_MILLISECONDS);
  }

  /** Ends the pending attempt, if there is one. */
  function settleAttempt(outcome: GoalAttemptOutcome) {
    if (!pendingAttempt) {
      return;
    }

    const { actionType, deadlineCheckTimer, isShownByCaller, resolve } = pendingAttempt;

    pendingAttempt = null;
    clearInterval(deadlineCheckTimer);
    clearTimeout(guardTimer);
    useGameplayStore.setState({ guardedActionType: actionType, pendingActionType: null });
    guardTimer = setTimeout(
      () => useGameplayStore.setState({ guardedActionType: null }),
      ATTEMPT_GUARD_MILLISECONDS,
    );

    if (!isShownByCaller) {
      showFeedback(actionType, outcome);
    }

    resolve(outcome);
  }

  function handleResolvedGoal(result: Extract<GoalResult, { status: "missed" | "scored" }>) {
    useGameplayStore.setState({ playerLevel: result.playerLevel, totalGoals: result.effectiveTotalGoals });

    if (result.actionType === "auto") {
      return;
    }

    const { actionType } = result;

    useGameplayStore.setState(({ usedActionTypes }) => ({
      usedActionTypes: [...usedActionTypes.filter((usedActionType) => usedActionType !== actionType), actionType],
    }));

    if (pendingAttempt?.actionType === actionType) {
      settleAttempt(result);
    } else if (unansweredActionType === actionType) {
      showFeedback(actionType, result);
    }

    if (unansweredActionType === actionType) {
      unansweredActionType = null;
    }

    cooldownsRefresher.refresh();

    if (result.status === "scored") {
      coinsRefresher.refresh();
    }
  }

  /** The server sends the results to every tab of the player, not only to the one that made the attempt. */
  function handleGoalResult(result: GoalResult) {
    switch (result.status) {
    case "missed":
    case "scored":
      handleResolvedGoal(result);
      return;

    case "cooldown": {
      const attemptedActionType = pendingAttempt?.actionType;
      const deadline = Date.now() + result.ttlRemainingSeconds * 1000;

      if (attemptedActionType) {
        useGameplayStore.setState(({ cooldownDeadlines }) => ({
          cooldownDeadlines: cooldownDeadlines && { ...cooldownDeadlines, [attemptedActionType]: deadline },
        }));
      }
      break;
    }

    case "match_not_in_progress":
      matchRefresher.refresh();
      break;

    case "offline":
      // An offline answer that arrives after the timeout still needs the reconnection.
      if (pendingAttempt || unansweredActionType) {
        settleAttempt(result);
        // The server puts a player in play when the socket connects.
        socketClient.disconnect();
        socketClient.connect();
        return;
      }
      break;
    }

    settleAttempt(result);
    cooldownsRefresher.refresh();
  }

  function handleConnectionStatus(status: SocketConnectionStatus) {
    if (status === "connected") {
      cooldownsRefresher.refresh();
      matchRefresher.refresh();
      coinsRefresher.refresh();
      return;
    }

    cooldownsRefresher.stop();
    matchRefresher.stop();
    coinsRefresher.stop();
    useGameplayStore.setState({ isCooldownCurrent: false });
    settleAttempt({ status: "connection_lost" });
  }

  function start(): void {
    if (removeListeners) {
      return;
    }

    const removeResultListener = socketClient.on("goal_result", handleGoalResult);
    const removeConnectionListener = useSocketConnectionStore.subscribe(({ status }, previousConnection) => {
      if (status !== previousConnection.status) {
        handleConnectionStatus(status);
      }
    });

    removeListeners = () => {
      removeResultListener();
      removeConnectionListener();
    };
    handleConnectionStatus(useSocketConnectionStore.getState().status);
  }

  function stop(): void {
    removeListeners?.();
    removeListeners = null;
    handleConnectionStatus("disconnected");
    clearTimeout(guardTimer);
    clearTimeout(feedbackTimer);
    unansweredActionType = null;
    // Another account may log in without a reload.
    useGameplayStore.setState(INITIAL_GAMEPLAY_STATE);
  }

  /**
   * Sends one attempt and waits for the answer, for at most 8 s of the clock on the wall. It never rejects.
   * The action bar also shows the outcome, unless `isShownByCaller`.
   */
  function attemptGoal(
    actionType: ManualGoalActionType,
    { isShownByCaller = false }: AttemptGoalOptions = {},
  ): Promise<GoalAttemptOutcome> {
    const gameplay = useGameplayStore.getState();
    const { isBlocked } = getActionAvailability(actionType, gameplay, useSocketConnectionStore.getState().status);
    const cooldownDeadline = gameplay.cooldownDeadlines?.[actionType] ?? Infinity;

    if (
      isBlocked ||
      cooldownDeadline > Date.now() ||
      !gameplay.currentMatch ||
      !socketClient.emit("attempt_goal", { actionType, matchId: gameplay.currentMatch.id })
    ) {
      return Promise.resolve({ status: "not_sent" });
    }

    return new Promise((resolve) => {
      const resultDeadline = Date.now() + GOAL_RESULT_TIMEOUT_MILLISECONDS;

      // Not one long timer, which would stop while the computer sleeps.
      const deadlineCheckTimer = setInterval(() => {
        if (Date.now() >= resultDeadline) {
          settleAttempt({ status: "timeout" });
          // The server may have used the attempt.
          cooldownsRefresher.refresh();
        }
      }, RESULT_DEADLINE_CHECK_MILLISECONDS);

      pendingAttempt = { actionType, deadlineCheckTimer, isShownByCaller, resolve };
      unansweredActionType = actionType;
      clearTimeout(feedbackTimer);
      useGameplayStore.setState({ feedback: null, pendingActionType: actionType });
    });
  }

  /**
   * For a caller that had to show an outcome (`isShownByCaller`) and closed before that: the action bar shows it.
   * Nothing happens after `stop()`, because the message would be for the next account.
   */
  function showOutcome(actionType: ManualGoalActionType, outcome: GoalAttemptOutcome): void {
    if (removeListeners) {
      showFeedback(actionType, outcome);
    }
  }

  return {
    attemptGoal,
    /** For when something else changed the coins, such as a purchase. */
    refreshCoins: coinsRefresher.refresh,
    /** For when something else changed which match the player is in, such as a transfer to another club. */
    refreshCurrentMatch: matchRefresher.refresh,
    showOutcome,
    start,
    stop,
  };
}

export type GameplayClient = ReturnType<typeof createGameplayClient>;
