import type { LevelIconName } from "@/components/levels/levels-data";
import type { AllTimeRankingEntry } from "@/lib/game-data-api";

import { getImageUrl } from "../../lib/image-url.ts";

export type RankingRow = {
  clubId?: string;
  clubImageUrl?: string;
  /** `null` when the player has no club. */
  clubName: string | null;
  /** Only in the mock data: the clubs of the API have no short name. */
  clubShortName?: string;
  id: string;
  /** Only in the mock data: the ranking of the API has only the number of the level. */
  levelIconName?: LevelIconName;
  levelNumber: number;
  playerName: string;
  position: number;
  totalGoals: number;
};

export function toRankingRows(ranking: AllTimeRankingEntry[]): RankingRow[] {
  return ranking.map(({ club, player, position, totalGoals }) => ({
    clubId: club?.id,
    clubImageUrl: getImageUrl(club?.logoUrl ?? null),
    clubName: club?.name ?? null,
    id: player.id,
    levelNumber: player.level,
    playerName: player.name,
    position,
    totalGoals,
  }));
}
