import { type SeasonRecordType } from "@/db/schema";
import { getCupRules } from "@/config/cupRules";
import { db } from "@/lib/drizzle";
import {
  listCompetitionsProgress,
  type CompetitionProgressRow,
} from "@/repositories/competitionSetupRepository";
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
  listSeasonsForAdmin,
  type SeasonAdminRow,
} from "@/repositories/seasonRepository";
import { getPaginationOffset, type Pagination } from "@/utils/pagination";

export async function getSeasonsPage({ page, limit }: Pagination) {
  const [seasons, total] = await Promise.all([
    listSeasons({ db, limit, offset: getPaginationOffset({ page, limit }) }),
    countSeasons({ db }),
  ]);

  return { seasons, page, limit, total };
}

type CompetitionStatus = "draft" | "scheduled" | "in_progress" | "finished";

function getCompetitionStatus({
  totalMatches,
  scheduledMatches,
  startedMatches,
  finishedMatches,
}: CompetitionProgressRow): CompetitionStatus {
  if (scheduledMatches === 0) {
    return "draft";
  }

  if (finishedMatches === totalMatches) {
    return "finished";
  }

  return startedMatches > 0 ? "in_progress" : "scheduled";
}

interface GetSeasonStatusProps {
  season: SeasonAdminRow;
  competitionStatuses: CompetitionStatus[];
  now: Date;
}

// Both a draft season and a draft competition have no calendar yet.
function getSeasonStatus({
  season,
  competitionStatuses,
  now,
}: GetSeasonStatusProps): CompetitionStatus {
  if (competitionStatuses.every((status) => status === "draft")) {
    return "draft";
  }

  if (competitionStatuses.every((status) => status === "finished")) {
    return "finished";
  }

  const hasStarted = competitionStatuses.some(
    (status) => status === "in_progress" || status === "finished"
  );

  return hasStarted || (season.startsAt && season.startsAt <= now) ? "in_progress" : "scheduled";
}

// Every season with its competitions and their status. nextSeasonId is set once the season is rolled over.
export async function getSeasonsPageForAdmin({ page, limit }: Pagination) {
  const [seasons, total] = await Promise.all([
    listSeasonsForAdmin({ db, limit, offset: getPaginationOffset({ page, limit }) }),
    countSeasons({ db }),
  ]);
  const competitionRows = await listCompetitionsProgress({
    db,
    seasonIds: seasons.map((season) => season.id),
  });
  const now = new Date();

  return {
    seasons: seasons.map((season) => {
      const competitions = competitionRows
        .filter((competition) => competition.seasonId === season.id)
        .map((competition) => ({
          id: competition.id,
          type: competition.type,
          name: competition.name,
          status: getCompetitionStatus(competition),
          totalMatches: competition.totalMatches,
          finishedMatches: competition.finishedMatches,
          // Prizes, squad rule and if it is repeated in the next season
          cupRules:
            competition.type === "cup"
              ? getCupRules({ cupName: competition.name, cupRules: competition.cupRules })
              : null,
        }));

      return {
        ...season,
        status: getSeasonStatus({
          season,
          competitionStatuses: competitions.map((competition) => competition.status),
          now,
        }),
        competitions,
      };
    }),
    page,
    limit,
    total,
  };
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
    cups: cups.map(({ id, name, cupRules }) => ({
      id,
      name,
      usesSquads: getCupRules({ cupName: name, cupRules }).usesSquads,
    })),
  };
}

type SeasonRecordOverview = {
  type: SeasonRecordType;
  goals: number;
  recordedAt: Date;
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

  for (const { type, recordValue, updatedAt, player, club } of recordHolders) {
    // The record row only changes with its value, so a player who ties the record keeps the first date.
    const record = recordByType.get(type) ?? {
      type,
      goals: recordValue,
      recordedAt: updatedAt,
      holders: [],
    };

    if (player) {
      record.holders.push({ ...player, club });
    }

    recordByType.set(type, record);
  }

  return { records: Array.from(recordByType.values()) };
}
