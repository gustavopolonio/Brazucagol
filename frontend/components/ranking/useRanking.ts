"use client";

import { rankingPlayers } from "@/components/ranking/ranking-data";
import { getLevelForGoals } from "@/components/ranking/ranking-level-utils";
import { toRankingRows, type RankingRow } from "@/components/ranking/ranking-view";
import { getMockClubId } from "@/components/rounds/rounds-data";
import { useServerList } from "@/components/session/useServerList";
import { gameDataApi } from "@/lib/game-data-api";
import type { ServerList } from "@/lib/server-list";
import { SERVER_URL } from "@/lib/server-url";

type Ranking = {
  list: ServerList<RankingRow>;
  reload: () => void;
};

async function loadRankingRows(signal: AbortSignal): Promise<RankingRow[]> {
  return toRankingRows(await gameDataApi.getAllTimeRanking(signal));
}

function useServerRanking(): Ranking {
  return useServerList(loadRankingRows, "Não foi possível carregar o ranking.");
}

const MOCK_RANKING: Ranking = {
  list: {
    items: rankingPlayers.map((player, index) => {
      const { iconName, levelNumber } = getLevelForGoals(player.totalGoals);

      return {
        ...player,
        clubId: getMockClubId(player.clubShortName),
        clubName: player.clubShortName,
        id: player.playerName,
        levelIconName: iconName,
        levelNumber,
        position: index + 1,
      };
    }),
    status: "ready",
  },
  reload: () => {},
};

export const useRanking = SERVER_URL ? useServerRanking : () => MOCK_RANKING;
