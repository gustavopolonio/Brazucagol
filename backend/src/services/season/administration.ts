import { STANDARD_CUP_RULES, type CupPlacementPrize, type CupRules } from "@/config/cupRules";
import { type Season } from "@/db/schema";
import { type Transaction } from "@/lib/drizzle";
import { listActiveClubs } from "@/repositories/clubRepository";
import {
  listCompetitionsProgress,
  listCupRounds,
  type CompetitionProgressRow,
} from "@/repositories/competitionSetupRepository";
import { getSeasonPausesBySeasonId } from "@/repositories/seasonPausesRepository";
import {
  clearSeasonScheduleDates,
  countSeasons,
  getLatestScheduledSeason,
  getOverlappingSeason,
  getSeasonByName,
  getSeasonByPreviousSeasonId,
  getSeasonForUpdate,
  lockSeasonPendingMatches,
  lockSeasonsCalendar,
} from "@/repositories/seasonRepository";
import { createDrawnCup, type CupBracket } from "@/services/cup";
import { MAX_CUP_CLUBS, seedCupRounds } from "@/services/cup/rounds";
import {
  assertValidDivisionClubIds,
  bootstrapLeague,
  buildDoubleRoundRobinSchedule,
  buildLeagueDivisionName,
  LEAGUE_DIVISION_LETTERS,
  randomlySplitClubsIntoDivisions,
} from "@/services/league";
import { createSeason, isValidSeasonName } from "@/services/season";
import { scheduleSeasonMatches } from "@/services/season/schedule";
import { SeasonAdministrationError } from "@/services/seasonAdministrationError";
import { shuffle, toRoundStartDate } from "@/utils";

interface CreateDraftSeasonProps {
  db: Transaction;
  seasonName: string;
  skipRollover: boolean;
}

// The season has no dates until it is started.
export async function createDraftSeason({
  db,
  seasonName,
  skipRollover,
}: CreateDraftSeasonProps): Promise<Season> {
  if (!isValidSeasonName(seasonName)) {
    throw new SeasonAdministrationError(
      "invalid_season_name",
      `Season name must be two consecutive years like 2025/2026, got "${seasonName}".`
    );
  }

  await lockSeasonsCalendar({ db });

  if (await getSeasonByName({ db, seasonName })) {
    throw new SeasonAdministrationError(
      "season_name_taken",
      `Season "${seasonName}" already exists.`
    );
  }

  // The rollovers name the next seasons year after year and stop at a name that is taken. So when there
  // is any other season, sooner or later the new one stops the rollover of an earlier season, or is
  // stopped by a later one.
  if (!skipRollover && (await countSeasons({ db })) > 0) {
    throw new SeasonAdministrationError(
      "season_would_block_rollover",
      `The rollover creates every season after the first one. Creating season "${seasonName}" by hand would stop a rollover, without promotions and relegations. If another season was created by mistake, delete it. To accept it, use skipRollover (--skip-rollover in the script).`
    );
  }

  return createSeason(seasonName, { db });
}

interface SeasonProps {
  db: Transaction;
  seasonId: string;
}

export async function lockExistingSeason({ db, seasonId }: SeasonProps): Promise<Season> {
  const season = await getSeasonForUpdate({ db, seasonId });

  if (!season) {
    throw new SeasonAdministrationError(
      "season_not_found",
      `Season not found. Season id: ${seasonId}`
    );
  }

  return season;
}

// Matches created after the season was scheduled would have no date, so the season would never end.
async function lockSeasonWithoutCalendar({
  db,
  seasonId,
}: SeasonProps): Promise<CompetitionProgressRow[]> {
  await lockExistingSeason({ db, seasonId });

  const competitions = await listCompetitionsProgress({ db, seasonIds: [seasonId] });

  if (competitions.some((competition) => competition.scheduledMatches > 0)) {
    throw new SeasonAdministrationError(
      "season_already_scheduled",
      "The season already has a calendar, so no competition can be added to it."
    );
  }

  return competitions;
}

interface AssertActiveClubsProps {
  clubIds: string[];
  activeClubIds: string[];
}

function assertActiveClubs({ clubIds, activeClubIds }: AssertActiveClubsProps): void {
  const activeClubIdSet = new Set(activeClubIds);
  const unknownClubIds = clubIds.filter((clubId) => !activeClubIdSet.has(clubId));

  if (unknownClubIds.length > 0) {
    throw new SeasonAdministrationError(
      "invalid_clubs",
      `Club(s) not found: ${unknownClubIds.join(", ")}.`
    );
  }
}

async function listActiveClubIds(db: Transaction): Promise<string[]> {
  const clubs = await listActiveClubs({ db });

  return clubs.map((club) => club.id);
}

interface AddLeagueToSeasonProps {
  db: Transaction;
  seasonId: string;
  divisionClubIds?: string[][]; // One list per division, best division first. Random when omitted
}

// The same divisions, with the clubs in the same order, always give the same matches.
export async function addLeagueToSeason({
  db,
  seasonId,
  divisionClubIds: requestedDivisionClubIds,
}: AddLeagueToSeasonProps) {
  const competitions = await lockSeasonWithoutCalendar({ db, seasonId });

  if (competitions.some((competition) => competition.type === "league")) {
    throw new SeasonAdministrationError(
      "season_already_has_league",
      "The season already has a league."
    );
  }

  const activeClubIds = await listActiveClubIds(db);
  const divisionClubIds =
    requestedDivisionClubIds ?? randomlySplitClubsIntoDivisions(activeClubIds);

  assertValidDivisionClubIds(divisionClubIds);
  assertActiveClubs({ clubIds: divisionClubIds.flat(), activeClubIds });

  const league = await bootstrapLeague({ db, seasonId, divisionClubIds });

  return {
    id: league.id,
    name: league.name,
    divisions: divisionClubIds.map((clubIds, index) => ({
      number: index + 1,
      name: buildLeagueDivisionName(LEAGUE_DIVISION_LETTERS[index]),
      clubIds,
      rounds: buildDoubleRoundRobinSchedule(clubIds).map(({ round, matches }) => ({
        leagueRound: round,
        matches,
      })),
    })),
  };
}

interface BuildCupRoundsProps {
  db: Transaction;
  bracket: CupBracket;
}

async function buildCupRounds({ db, bracket }: BuildCupRoundsProps) {
  const cupRounds = await listCupRounds({ db });
  const cupRoundByTotalClubs = new Map(cupRounds.map((round) => [round.totalClubs, round]));

  return bracket.rounds.map(({ totalClubs, matches }) => {
    const { name, slug, stage } = cupRoundByTotalClubs.get(totalClubs);

    return {
      name,
      slug,
      stage,
      totalClubs,
      // A club is null until the winner of the match at that index of the previous round is known.
      matches: matches.map((match) => ({
        homeClubId: match.clubHomeId ?? null,
        awayClubId: match.clubAwayId ?? null,
        homeFromMatchIndex: match.homeFromMatchIndex ?? null,
        awayFromMatchIndex: match.awayFromMatchIndex ?? null,
      })),
    };
  });
}

interface ChooseCupRulesProps {
  cupName: string;
  prizes?: CupPlacementPrize[];
  usesSquads?: boolean;
}

function chooseCupRules({ cupName, prizes, usesSquads }: ChooseCupRulesProps): CupRules {
  const standardRules = STANDARD_CUP_RULES.get(cupName);

  if (standardRules) {
    if (prizes !== undefined || usesSquads !== undefined) {
      throw new SeasonAdministrationError(
        "invalid_cup_rules",
        `The prizes and the squad rule of "${cupName}" are set by its name. Do not send them, and edit the cup after it is created.`
      );
    }

    return standardRules;
  }

  if (!prizes) {
    throw new SeasonAdministrationError(
      "invalid_cup_rules",
      `The cup "${cupName}" needs its prizes. An empty list creates a cup without prizes. Only these have prizes of their own: ${[...STANDARD_CUP_RULES.keys()].join(", ")}.`
    );
  }

  return { prizes, usesSquads: usesSquads ?? false, repeatInNextSeason: false };
}

interface AddCupToSeasonProps extends ChooseCupRulesProps {
  db: Transaction;
  seasonId: string;
  drawnClubIds?: string[]; // In the order of the draw. A random draw of all the clubs when omitted
}

// The same clubs in the same order always give the same bracket.
export async function addCupToSeason({
  db,
  seasonId,
  cupName,
  prizes,
  usesSquads,
  drawnClubIds: requestedClubIds,
}: AddCupToSeasonProps) {
  const cupRules = chooseCupRules({ cupName, prizes, usesSquads });
  const competitions = await lockSeasonWithoutCalendar({ db, seasonId });

  const isSameName = (name: string) => name.toLowerCase() === cupName.toLowerCase();

  if (competitions.some(({ type, name }) => type === "cup" && isSameName(name))) {
    throw new SeasonAdministrationError(
      "season_already_has_cup",
      `The season already has the cup "${cupName}".`
    );
  }

  const activeClubIds = await listActiveClubIds(db);
  const drawnClubIds = requestedClubIds ?? shuffle(activeClubIds);

  if (drawnClubIds.length < 2 || drawnClubIds.length > MAX_CUP_CLUBS) {
    throw new SeasonAdministrationError(
      requestedClubIds ? "invalid_clubs" : "unexpected_clubs_count",
      `A cup needs from 2 to ${MAX_CUP_CLUBS} clubs, got ${drawnClubIds.length}.`
    );
  }

  if (new Set(drawnClubIds).size !== drawnClubIds.length) {
    throw new SeasonAdministrationError("invalid_clubs", "A club is listed more than once.");
  }

  assertActiveClubs({ clubIds: drawnClubIds, activeClubIds });

  await seedCupRounds({ db });
  const { cup, bracket } = await createDrawnCup({
    db,
    seasonId,
    cupName,
    cupRules,
    drawnClubIds,
  });

  return {
    id: cup.id,
    name: cup.name,
    ...cupRules,
    clubIds: drawnClubIds,
    rounds: await buildCupRounds({ db, bracket }),
  };
}

// Locks the season and its matches, so the lifecycle worker cannot start a round until the commit.
export async function lockSeasonBeforeFirstRound({ db, seasonId }: SeasonProps) {
  const season = await lockExistingSeason({ db, seasonId });
  await lockSeasonPendingMatches({ db, seasonId });

  const competitions = await listCompetitionsProgress({ db, seasonIds: [seasonId] });

  if (competitions.some((competition) => competition.startedMatches > 0)) {
    throw new SeasonAdministrationError(
      "season_rounds_already_started",
      "The first round of the season has already started."
    );
  }

  return { season, competitions };
}

interface AssertRolloverNotBlockedProps {
  db: Transaction;
  seasonId: string;
  startsAt: Date;
}

// A season is never rolled over once a later one has dates.
async function assertRolloverNotBlocked({
  db,
  seasonId,
  startsAt,
}: AssertRolloverNotBlockedProps): Promise<void> {
  const latestSeason = await getLatestScheduledSeason({ db, exceptSeasonId: seasonId });

  if (!latestSeason) {
    return;
  }

  const isRolledOver = await getSeasonByPreviousSeasonId({
    db,
    previousSeasonId: latestSeason.id,
  });

  if (latestSeason.startsAt < startsAt && isRolledOver) {
    return;
  }

  throw new SeasonAdministrationError(
    "season_would_block_rollover",
    `With season "${latestSeason.name}", the earlier of the two seasons would never be rolled over. Send skipRollover to accept it, without promotions and relegations.`
  );
}

interface StartSeasonProps {
  db: Transaction;
  seasonId: string;
  startsAt: Date;
  skipRollover: boolean;
  currentDate?: Date;
}

// Gives a date to every round, one per day from the day of startsAt. The lifecycle worker starts the
// first one at its date. Until then the season can be started again, with another date.
export async function startSeason({
  db,
  seasonId,
  startsAt,
  skipRollover,
  currentDate = new Date(),
}: StartSeasonProps) {
  await lockSeasonsCalendar({ db });
  const { competitions } = await lockSeasonBeforeFirstRound({ db, seasonId });
  const leaguesCount = competitions.filter((competition) => competition.type === "league").length;

  // The rollover needs exactly one.
  if (leaguesCount !== 1) {
    throw new SeasonAdministrationError(
      "season_without_single_league",
      `The season needs exactly 1 league to start, got ${leaguesCount}.`
    );
  }

  const firstRoundDate = toRoundStartDate(startsAt);

  // Rounds dated in the past would be started and finished right away, without being played.
  if (firstRoundDate <= currentDate) {
    throw new SeasonAdministrationError(
      "start_in_past",
      `The first round would start at ${firstRoundDate.toISOString()}, which is not in the future.`
    );
  }

  if (!skipRollover) {
    await assertRolloverNotBlocked({ db, seasonId, startsAt: firstRoundDate });
  }

  const pauses = await getSeasonPausesBySeasonId({ db, seasonId });
  const { schedule, seasonEndsAt } = await scheduleSeasonMatches({
    db,
    seasonId,
    seasonStartsAt: firstRoundDate,
    pauses,
  });
  const overlappingSeason = await getOverlappingSeason({
    db,
    exceptSeasonId: seasonId,
    startsAt: firstRoundDate,
    endsAt: seasonEndsAt,
  });

  if (overlappingSeason) {
    throw new SeasonAdministrationError(
      "season_dates_overlap",
      `The season would be played from ${firstRoundDate.toISOString()} to ${seasonEndsAt.toISOString()}, at the same time as season "${overlappingSeason.name}".`
    );
  }

  const competitionById = new Map(
    competitions.map(({ id, name, type }) => [id, { id, name, type }])
  );
  const cupRounds = await listCupRounds({ db });
  const cupRoundById = new Map(
    cupRounds.map(({ id, name, slug, stage }) => [id, { id, name, slug, stage }])
  );

  return {
    seasonId,
    startsAt: firstRoundDate,
    endsAt: seasonEndsAt,
    rounds: schedule.map((round, index) => ({
      number: index + 1,
      date: round.date,
      competition: competitionById.get(round.competitionId),
      leagueRound: round.kind === "league" ? round.leagueRound : null,
      cupRound: round.kind === "cup" ? cupRoundById.get(round.cupRoundId) : null,
    })),
  };
}

// Only before the first round: takes the dates away, so the season waits for another start.
export async function cancelSeasonStart({ db, seasonId }: SeasonProps): Promise<void> {
  await lockSeasonsCalendar({ db });
  const { season } = await lockSeasonBeforeFirstRound({ db, seasonId });

  if (!season.startsAt && !season.endsAt) {
    throw new SeasonAdministrationError("season_not_scheduled", "The season has no dates.");
  }

  await clearSeasonScheduleDates({ db, seasonId });
}
