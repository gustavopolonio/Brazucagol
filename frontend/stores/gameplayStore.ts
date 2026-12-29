import { create } from "zustand";

import type { CurrentMatch } from "../lib/gameplay-api.ts";
import type { GoalResult, ManualGoalActionType } from "../lib/socket-events.ts";

/**
 * How an attempt ended. Everything but these three is what the server answered:
 * - `timeout`: no answer. The server may have used the attempt.
 * - `connection_lost`: the same, because the connection closed first.
 * - `not_sent`: the action was not available.
 */
export type GoalAttemptOutcome =
  | GoalResult
  | { status: "connection_lost" }
  | { status: "not_sent" }
  | { status: "timeout" };

export type GoalFeedback = {
  actionType: ManualGoalActionType;
  outcome: GoalAttemptOutcome;
};

export type GameplayState = {
  coins: number | null;
  /** When each cooldown ends, in the clock of this device. */
  cooldownDeadlines: Record<ManualGoalActionType, number> | null;
  /** `undefined` until it is loaded. */
  currentMatch: CurrentMatch | null | undefined;
  feedback: GoalFeedback | null;
  /** Just answered: a short pause, so that a quick click does not start another attempt. */
  guardedActionType: ManualGoalActionType | null;
  isAutoGoalActive: boolean;
  /** False from the moment the connection is lost until the cooldowns are loaded again. */
  isCooldownCurrent: boolean;
  isVipActive: boolean;
  pendingActionType: ManualGoalActionType | null;
  playerLevel: number | null;
  totalGoals: number | null;
  /** Actions that were just used, whose new cooldown was not loaded yet. */
  usedActionTypes: ManualGoalActionType[];
};

export const INITIAL_GAMEPLAY_STATE: GameplayState = {
  coins: null,
  cooldownDeadlines: null,
  currentMatch: undefined,
  feedback: null,
  guardedActionType: null,
  isAutoGoalActive: false,
  isCooldownCurrent: false,
  isVipActive: false,
  pendingActionType: null,
  playerLevel: null,
  totalGoals: null,
  usedActionTypes: [],
};

/**
 * Always values that came from the server. Only the gameplay client writes here, except for the level and the
 * goals, that the player profile client also writes: they are the last ones that the server sent, in any way.
 */
export const useGameplayStore = create<GameplayState>(() => INITIAL_GAMEPLAY_STATE);
