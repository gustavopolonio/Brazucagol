"use client";

import { levels } from "@/components/levels/levels-data";
import { toLevelRows, type LevelRow, type LevelsPlayer } from "@/components/levels/levels-view";
import { usePlayerProfile } from "@/components/session/usePlayerProfile";
import { useServerList } from "@/components/session/useServerList";
import { gameDataApi } from "@/lib/game-data-api";
import type { PlayerProfile } from "@/lib/player-profile-api";
import type { ServerList } from "@/lib/server-list";
import { SERVER_URL } from "@/lib/server-url";

type Levels = {
  list: ServerList<LevelRow>;
  /** A list with only the logged in player. */
  playerList: ServerList<LevelsPlayer>;
  reload: () => void;
  reloadPlayer: () => void;
};

async function loadLevelRows(signal: AbortSignal): Promise<LevelRow[]> {
  return toLevelRows(await gameDataApi.getLevels(signal));
}

function toLevelsPlayer({ level, name, totalGoals }: PlayerProfile): LevelsPlayer {
  return { levelNumber: level.id, name, totalGoals };
}

function useServerLevels(): Levels {
  const { list, reload } = useServerList(loadLevelRows, "Não foi possível carregar os níveis.");
  const { list: playerList, reload: reloadPlayer } = usePlayerProfile(toLevelsPlayer);

  return { list, playerList, reload, reloadPlayer };
}

const MOCK_LEVELS: Levels = {
  list: { items: levels, status: "ready" },
  playerList: { items: [{ levelNumber: 9, name: "Boexatinha", totalGoals: 198 }], status: "ready" },
  reload: () => {},
  reloadPlayer: () => {},
};

export const useLevels = SERVER_URL ? useServerLevels : () => MOCK_LEVELS;
