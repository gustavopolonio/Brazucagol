"use client";

import { levels } from "@/components/levels/levels-data";
import { toLevelRows, type LevelRow } from "@/components/levels/levels-view";
import { useServerList } from "@/components/session/useServerList";
import { gameDataApi } from "@/lib/game-data-api";
import type { ServerList } from "@/lib/server-list";
import { SERVER_URL } from "@/lib/server-url";

type Levels = {
  /** `null` with real data: no endpoint of this version of the API tells the goals of the player. */
  currentPlayer: { name: string; totalGoals: number } | null;
  list: ServerList<LevelRow>;
  reload: () => void;
};

async function loadLevelRows(signal: AbortSignal): Promise<LevelRow[]> {
  return toLevelRows(await gameDataApi.getLevels(signal));
}

function useServerLevels(): Levels {
  return { currentPlayer: null, ...useServerList(loadLevelRows, "Não foi possível carregar os níveis.") };
}

const MOCK_LEVELS: Levels = {
  currentPlayer: { name: "Boexatinha", totalGoals: 198 },
  list: { items: levels, status: "ready" },
  reload: () => {},
};

export const useLevels = SERVER_URL ? useServerLevels : () => MOCK_LEVELS;
