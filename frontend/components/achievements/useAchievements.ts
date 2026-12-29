"use client";

import { useEffect, useState } from "react";

import { achievements } from "@/components/achievements/achievements-data";
import {
  isAchievementUnlock,
  toAchievementItem,
  type AchievementItem,
} from "@/components/achievements/achievements-view";
import { useServerData } from "@/components/session/useServerData";
import { achievementsApi } from "@/lib/achievements-api";
import { getGameSocketClient } from "@/lib/game-socket";
import { keepLastData } from "@/lib/keep-last-data";
import { startScreenRefresh } from "@/lib/screen-refresh";
import type { ServerList } from "@/lib/server-list";
import { SERVER_URL } from "@/lib/server-url";

type Achievements = {
  /** The list could not be loaded again, so it may miss the last unlocked achievement. */
  isOutdated: boolean;
  list: ServerList<AchievementItem>;
  /** Loads the list again and keeps the current one on the screen until then. */
  refresh: () => void;
  reload: () => void;
};

function useServerAchievements(): Achievements {
  const [loadAchievements] = useState(() => keepLastData((signal) => achievementsApi.getAchievements(signal)));
  const { content, refresh, reload } = useServerData(loadAchievements, "Não foi possível carregar as conquistas.");
  const isReady = content.status === "ready";

  useEffect(
    () =>
      startScreenRefresh({
        listen: (socketClient, onChange) =>
          socketClient.on("player:notification", (notification) => {
            if (isAchievementUnlock(notification)) {
              onChange();
            }
          }),
        refresh: () => void refresh(),
        socketClient: getGameSocketClient(),
      }),
    [refresh],
  );

  return {
    isOutdated: isReady && content.data.isOutdated,
    list: isReady ? { items: content.data.data.map(toAchievementItem), status: "ready" } : content,
    refresh: () => void refresh(),
    reload,
  };
}

const MOCK_ACHIEVEMENTS: Achievements = {
  isOutdated: false,
  list: { items: achievements.map(toAchievementItem), status: "ready" },
  refresh: () => {},
  reload: () => {},
};

export const useAchievements: () => Achievements = SERVER_URL ? useServerAchievements : () => MOCK_ACHIEVEMENTS;
