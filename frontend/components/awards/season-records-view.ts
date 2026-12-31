import type { SeasonRecord } from "@/lib/competitions-api";

import { formatBrasiliaDateTime } from "../../lib/brasiliaTime.ts";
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
  /** Date and time in Brasília. */
  recordedAtText: string;
  title: string;
  type: SeasonRecord["type"];
};

export const recordTitleByType: Record<SeasonRecord["type"], string> = {
  hour_goals: "Recorde da hora",
  round_goals: "Recorde da rodada",
};

export function toSeasonRecordCards(records: SeasonRecord[]): SeasonRecordCard[] {
  return records.map(({ goals, holders, recordedAt, type }) => ({
    goals,
    holders: holders.map(({ club, id, name }) => ({
      clubImageUrl: getImageUrl(club?.logoUrl ?? null),
      clubName: club?.name ?? null,
      id,
      playerName: name,
    })),
    recordedAtText: formatBrasiliaDateTime(new Date(recordedAt)),
    title: recordTitleByType[type],
    type,
  }));
}
