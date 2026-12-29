"use client";

import { useState } from "react";

import type { ActionButtonState } from "@/components/layout/layoutTypes";
import { getActionBarMessage, type ActionBarMessage } from "@/lib/action-bar-messages";
import { getActionAvailability } from "@/lib/action-availability";
import { getGameplayClient } from "@/lib/gameplay";
import { SERVER_URL } from "@/lib/server-url";
import type { GoalActionType, ManualGoalActionType } from "@/lib/socket-events";
import { useGameplayStore } from "@/stores/gameplayStore";
import { useSocketConnectionStore } from "@/stores/socketConnectionStore";

type ActionBarState = {
  attemptGoal: (actionType: ManualGoalActionType) => void;
  buttonStates: Record<GoalActionType, ActionButtonState>;
  message: ActionBarMessage | null;
};

/** The usual cooldowns of the server. The time that is left always comes from it. */
const STANDARD_COOLDOWN_SECONDS = 600;
const VIP_COOLDOWN_SECONDS = 300;

const MOCK_COOLDOWN_SECONDS: Record<GoalActionType, { remaining: number; total: number }> = {
  auto: { remaining: 0, total: 90 },
  penalty: { remaining: 87, total: 180 },
  free_kick: { remaining: 42, total: 150 },
  trail: { remaining: 0, total: 120 },
};

function useServerActionBar(): ActionBarState {
  const gameplay = useGameplayStore();
  const connection = useSocketConnectionStore();

  function getButtonState(actionType: GoalActionType): ActionButtonState {
    return {
      ...getActionAvailability(actionType, gameplay, connection.status),
      // The API does not say when the next auto goal is.
      cooldownDeadline: actionType === "auto" ? null : gameplay.cooldownDeadlines?.[actionType] ?? null,
      cooldownTotalSeconds: gameplay.isVipActive ? VIP_COOLDOWN_SECONDS : STANDARD_COOLDOWN_SECONDS,
    };
  }

  return {
    attemptGoal: (actionType) => void getGameplayClient()?.attemptGoal(actionType),
    buttonStates: {
      auto: getButtonState("auto"),
      free_kick: getButtonState("free_kick"),
      penalty: getButtonState("penalty"),
      trail: getButtonState("trail"),
    },
    message: getActionBarMessage(gameplay, connection),
  };
}

function useMockActionBar(): ActionBarState {
  const [openedTimestamp] = useState(() => Date.now());

  function getButtonState(actionType: GoalActionType): ActionButtonState {
    const { remaining, total } = MOCK_COOLDOWN_SECONDS[actionType];

    return {
      appearance: "normal",
      cooldownDeadline: openedTimestamp + remaining * 1000,
      cooldownTotalSeconds: total,
      isBlocked: false,
    };
  }

  return {
    attemptGoal: () => {},
    buttonStates: {
      auto: getButtonState("auto"),
      free_kick: getButtonState("free_kick"),
      penalty: getButtonState("penalty"),
      trail: getButtonState("trail"),
    },
    message: null,
  };
}

export const useActionBar = SERVER_URL ? useServerActionBar : useMockActionBar;
