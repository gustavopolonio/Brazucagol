import type { SeasonRecord } from "@/lib/competitions-api";

import { getImageUrl } from "../../lib/image-url.ts";

export type SeasonRecordCard = {
  goals: number;
  holders: {
    clubImageUrl?: string;
    /** `null` when the player has no club. */
    clubName: string | null;
    id: string;
    playerName: string;
  }[];
  title: string;
  type: SeasonRecord["type"];
};

const recordTitleByType: Record<SeasonRecord["type"], string> = {
  hour_goals: "Recorde da hora",
  round_goals: "Recorde da rodada",
};

export function toSeasonRecordCards(records: SeasonRecord[]): SeasonRecordCard[] {
  return records.map(({ goals, holders, type }) => ({
    goals,
    holders: holders.map(({ club, id, name }) => ({
      clubImageUrl: getImageUrl(club?.logoUrl ?? null),
      clubName: club?.name ?? null,
      id,
      playerName: name,
    })),
    title: recordTitleByType[type],
    type,
  }));
}
