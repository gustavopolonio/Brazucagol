import { type SeasonRecordType } from "@/db/schema";
import { db } from "@/lib/drizzle";
import { listLeagueDivisions } from "@/repositories/leagueRepository";
import {
  listSeasonRecordsWithHolders,
  type SeasonRecordHolderRow,
} from "@/repositories/seasonRecordsRepository";
import {
  countSeasons,
  getSeasonById,
  getSeasonCompetitionsBySeasonId,
  listSeasons,
} from "@/repositories/seasonRepository";
import { getPaginationOffset, type Pagination } from "@/utils/pagination";

export async function getSeasonsPage({ page, limit }: Pagination) {
  const [seasons, total] = await Promise.all([
    listSeasons({ db, limit, offset: getPaginationOffset({ page, limit }) }),
    countSeasons({ db }),
  ]);

  return { seasons, page, limit, total };
}

export async function getSeasonCompetitions(seasonId: string) {
  const season = await getSeasonById({ db, seasonId });

  if (!season) {
    return null;
  }

  const competitions = await getSeasonCompetitionsBySeasonId({ db, seasonId });
  const leagues = competitions.filter((competition) => competition.type === "league");
  const cups = competitions.filter((competition) => competition.type === "cup");
  const divisions = await listLeagueDivisions(leagues.map((league) => league.id));

  return {
    leagues: leagues.map((league) => ({
      id: league.id,
      name: league.name,
      divisions: divisions
        .filter((division) => division.competitionId === league.id)
        .map((division) => ({ number: division.divisionNumber, name: division.name })),
    })),
    cups: cups.map((cup) => ({ id: cup.id, name: cup.name })),
  };
}

type SeasonRecordOverview = {
  type: SeasonRecordType;
  goals: number;
  holders: Array<
    NonNullable<SeasonRecordHolderRow["player"]> & Pick<SeasonRecordHolderRow, "club">
  >;
};

export async function getSeasonRecordsOverview(seasonId: string) {
  const season = await getSeasonById({ db, seasonId });

  if (!season) {
    return null;
  }

  const recordHolders = await listSeasonRecordsWithHolders({ db, seasonId });
  const recordByType = new Map<SeasonRecordType, SeasonRecordOverview>();

  for (const { type, recordValue, player, club } of recordHolders) {
    const record = recordByType.get(type) ?? { type, goals: recordValue, holders: [] };

    if (player) {
      record.holders.push({ ...player, club });
    }

    recordByType.set(type, record);
  }

  return { records: Array.from(recordByType.values()) };
}
