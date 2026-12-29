import { Transaction } from "@/lib/drizzle";
import { and, eq } from "drizzle-orm";
import {
  competitionClubs,
  leagueDivisions,
  leagueStandings,
  matches,
  NewLeagueDivision,
  NewMatch,
} from "@/db/schema";
import { createCompetition } from "@/services/competition";
import { shuffle } from "@/utils";

const LEAGUE_NAME = "Liga Brazucagol";
export const LEAGUE_DIVISION_LETTERS = ["A", "B", "C", "D"] as const;
const CLUBS_PER_DIVISION = 20;

interface ClubDivision {
  clubId: string;
  divisionId: string;
}

interface LeagueMatch {
  homeClubId: string;
  awayClubId: string;
}

interface LeagueRound {
  round: number;
  matches: LeagueMatch[];
}

interface CreateLeagueDivisionsProps {
  db: Transaction;
  competitionId: string;
}

// Returns the division ids, best division first.
async function createLeagueDivisions({
  db,
  competitionId,
}: CreateLeagueDivisionsProps): Promise<string[]> {
  console.log("Creating league divisions...");

  const values: NewLeagueDivision[] = LEAGUE_DIVISION_LETTERS.map((letter, index) => ({
    competitionId,
    divisionNumber: index + 1,
    name: `Série ${letter}`,
  }));

  const divisions = await db
    .insert(leagueDivisions)
    .values(values)
    .returning({ id: leagueDivisions.id, divisionNumber: leagueDivisions.divisionNumber });

  console.log(`League divisions created - ${divisions.length} divison(s)`);

  return divisions
    .sort((division, otherDivision) => division.divisionNumber - otherDivision.divisionNumber)
    .map((division) => division.id);
}

export function assertValidDivisionClubIds(divisionClubIds: string[][]) {
  if (divisionClubIds.length !== LEAGUE_DIVISION_LETTERS.length) {
    throw new Error(
      `The league needs exactly ${LEAGUE_DIVISION_LETTERS.length} divisions, got ${divisionClubIds.length}.`
    );
  }

  divisionClubIds.forEach((clubIds, index) => {
    if (clubIds.length !== CLUBS_PER_DIVISION) {
      throw new Error(
        `Division ${LEAGUE_DIVISION_LETTERS[index]} needs exactly ${CLUBS_PER_DIVISION} clubs, got ${clubIds.length}.`
      );
    }
  });

  const seenClubIds = new Set<string>();

  for (const clubId of divisionClubIds.flat()) {
    if (seenClubIds.has(clubId)) {
      throw new Error(`Club ${clubId} is listed more than once in the league divisions.`);
    }

    seenClubIds.add(clubId);
  }
}

export function randomlySplitClubsIntoDivisions(clubIds: string[]): string[][] {
  const expectedClubsCount = LEAGUE_DIVISION_LETTERS.length * CLUBS_PER_DIVISION;

  if (clubIds.length !== expectedClubsCount) {
    throw new Error(`Expected exactly ${expectedClubsCount} clubs instead of ${clubIds.length}.`);
  }

  const shuffledClubIds = shuffle(clubIds);

  return LEAGUE_DIVISION_LETTERS.map((_, index) =>
    shuffledClubIds.slice(index * CLUBS_PER_DIVISION, (index + 1) * CLUBS_PER_DIVISION)
  );
}

interface AssignClubsToCompetitionProps {
  db: Transaction;
  competitionId: string;
  assignments: ClubDivision[];
}

export async function assignClubsToCompetition({
  db,
  competitionId,
  assignments,
}: AssignClubsToCompetitionProps) {
  console.log("Assigning clubs to divisions...");

  if (assignments.length === 0) throw new Error("No clubs assignments provided.");

  await db.insert(competitionClubs).values(
    assignments.map((a) => ({
      competitionId,
      divisionId: a.divisionId,
      clubId: a.clubId,
    }))
  );

  console.log(`Clubs assigned to divisions, competition id: ${competitionId}`);
}

interface CreateLeagueStandingsProps {
  db: Transaction;
  competitionId: string;
  assignments: ClubDivision[];
}

export async function createLeagueStandings({
  db,
  competitionId,
  assignments,
}: CreateLeagueStandingsProps) {
  console.log("Creating league standings...");

  if (assignments.length === 0) throw new Error("No clubs assignments provided.");

  const alreadyHasStandings = await db
    .select({ id: leagueStandings.id })
    .from(leagueStandings)
    .where(eq(leagueStandings.competitionId, competitionId));

  if (alreadyHasStandings.length > 0)
    throw new Error(`Competition already has standings, competition id: ${competitionId}`);

  await db.insert(leagueStandings).values(
    assignments.map((assignment) => ({
      competitionId,
      divisionId: assignment.divisionId,
      clubId: assignment.clubId,
    }))
  );

  console.log("League standings created");
}

export function buildDoubleRoundRobinSchedule(clubIds: string[]) {
  if (clubIds.length % 2 !== 0) throw new Error("Number of clubs must be even");

  const clubs = [...clubIds];
  const totalClubs = clubs.length;
  const roundsPerLeg = totalClubs - 1;
  const matchesPerRound = totalClubs / 2;

  const firstLeg: LeagueRound[] = [];

  // Circle method
  for (let round = 0; round < roundsPerLeg; round++) {
    const matches: LeagueMatch[] = [];

    // Each match from a round
    for (let matchIndex = 0; matchIndex < matchesPerRound; matchIndex++) {
      const clubA = clubs[matchIndex];
      const clubB = clubs[totalClubs - 1 - matchIndex];

      // Alternate home/away by round
      const isEven = round % 2 === 0;

      matches.push({
        homeClubId: isEven ? clubA : clubB,
        awayClubId: isEven ? clubB : clubA,
      });
    }

    firstLeg.push({ round, matches });

    // Rotate clubs (first club is fixed)
    clubs.splice(1, 0, clubs.pop());
  }

  const secondLeg: LeagueRound[] = firstLeg.map((round, index) => ({
    round: roundsPerLeg + index,
    matches: round.matches.map((match) => ({
      homeClubId: match.awayClubId,
      awayClubId: match.homeClubId,
    })),
  }));

  return [...firstLeg, ...secondLeg];
}

interface BuildLeagueScheduleProps {
  db: Transaction;
  competitionId: string;
}

export async function buildLeagueMatches({ db, competitionId }: BuildLeagueScheduleProps) {
  console.log(`Building league schedule for competition id: ${competitionId}`);

  // Check if competition already has matches
  const alreadyHasMatches = await db
    .select()
    .from(matches)
    .where(eq(matches.competitionId, competitionId));

  if (alreadyHasMatches.length > 0)
    throw new Error(`Competition already has matches, competition id: ${competitionId}`);

  // Get league divisions
  const divisions = await db
    .select({ id: leagueDivisions.id })
    .from(leagueDivisions)
    .where(eq(leagueDivisions.competitionId, competitionId));

  const allMatches: NewMatch[] = [];

  for (const division of divisions) {
    // Get clubs of this division
    const clubsFromCurrentDivision = await db
      .select({ clubId: competitionClubs.clubId })
      .from(competitionClubs)
      .where(
        and(
          eq(competitionClubs.competitionId, competitionId),
          eq(competitionClubs.divisionId, division.id)
        )
      );

    if (clubsFromCurrentDivision.length !== CLUBS_PER_DIVISION)
      throw new Error(`Division ${division.id} does not have ${CLUBS_PER_DIVISION} clubs`);

    const clubIds = clubsFromCurrentDivision.map((club) => club.clubId);

    const currentDivisionRounds = buildDoubleRoundRobinSchedule(clubIds);

    for (const round of currentDivisionRounds) {
      for (const match of round.matches) {
        allMatches.push({
          competitionId,
          divisionId: division.id,
          clubHomeId: match.homeClubId,
          clubAwayId: match.awayClubId,
          leagueRound: round.round,
          type: "league",
        });
      }
    }
  }

  console.log(`Builded league schedule for competitionId: ${competitionId}`);

  return allMatches;
}

interface PersistLeagueMatchesProps {
  db: Transaction;
  matchesToPersist: NewMatch[];
}

export async function persistLeagueMatches({ db, matchesToPersist }: PersistLeagueMatchesProps) {
  console.log(`
    Persisting ${matchesToPersist.length} league matches ...
    competition id: ${matchesToPersist[0].competitionId}  
  `);

  if (matchesToPersist.length === 0) throw new Error("No matches to insert");

  await db.insert(matches).values(matchesToPersist);

  console.log("League matches persisted");
}

interface BootstrapLeagueProps {
  db: Transaction;
  seasonId: string;
  divisionClubIds: string[][]; // One list per division, best division first
}

export async function bootstrapLeague({ db, seasonId, divisionClubIds }: BootstrapLeagueProps) {
  assertValidDivisionClubIds(divisionClubIds);

  const league = await createCompetition({
    db,
    seasonId,
    competitionName: LEAGUE_NAME,
    competitionType: "league",
  });

  const divisionIds = await createLeagueDivisions({ db, competitionId: league.id });
  const assignments: ClubDivision[] = divisionIds.flatMap((divisionId, index) =>
    divisionClubIds[index].map((clubId) => ({ clubId, divisionId }))
  );

  await assignClubsToCompetition({ db, competitionId: league.id, assignments });
  await createLeagueStandings({ db, competitionId: league.id, assignments });

  const leagueMatches = await buildLeagueMatches({ db, competitionId: league.id });

  await persistLeagueMatches({ db, matchesToPersist: leagueMatches });

  return league;
}
