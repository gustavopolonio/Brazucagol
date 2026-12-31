import { and, asc, desc, eq, gt, inArray, isNotNull, isNull, lte, ne, or } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { type CupRules } from "@/config/cupRules";
import {
  clubMembers,
  competitions,
  cupRounds,
  matches,
  type Competition,
  type CupRound,
  type Match,
} from "@/db/schema";
import { db, type Transaction } from "@/lib/drizzle";

type DbClient = (typeof import("@/lib/drizzle"))["db"];

const FINAL_STAGE = 0;

export type CupMatchRow = Pick<
  Match,
  | "id"
  | "cupRoundId"
  | "homeFromMatchId"
  | "awayFromMatchId"
  | "winnerClubId"
  | "status"
  | "date"
  | "homeGoals"
  | "awayGoals"
  | "isThirdPlace"
> & {
  homeClubId: Match["clubHomeId"];
  awayClubId: Match["clubAwayId"];
  roundName: CupRound["name"];
  roundSlug: CupRound["slug"];
  roundStage: CupRound["stage"];
  roundTotalClubs: CupRound["totalClubs"];
};

export async function getCupMatches(cupId: string): Promise<CupMatchRow[]> {
  const cupMatches = await db
    .select({
      id: matches.id,
      cupRoundId: matches.cupRoundId,
      homeClubId: matches.clubHomeId,
      awayClubId: matches.clubAwayId,
      homeFromMatchId: matches.homeFromMatchId,
      awayFromMatchId: matches.awayFromMatchId,
      winnerClubId: matches.winnerClubId,
      status: matches.status,
      date: matches.date,
      homeGoals: matches.homeGoals,
      awayGoals: matches.awayGoals,
      isThirdPlace: matches.isThirdPlace,
      roundName: cupRounds.name,
      roundSlug: cupRounds.slug,
      roundStage: cupRounds.stage,
      roundTotalClubs: cupRounds.totalClubs,
    })
    .from(matches)
    .innerJoin(cupRounds, eq(matches.cupRoundId, cupRounds.id))
    .where(and(eq(matches.competitionId, cupId), eq(matches.type, "cup")))
    .orderBy(desc(cupRounds.stage), asc(matches.bracketPosition), asc(matches.id));

  return cupMatches;
}

interface ListCupsWithoutRulesProps {
  db: Transaction;
}

export async function listCupsWithoutRules({
  db,
}: ListCupsWithoutRulesProps): Promise<Pick<Competition, "id" | "name">[]> {
  return db
    .select({ id: competitions.id, name: competitions.name })
    .from(competitions)
    .where(and(eq(competitions.type, "cup"), isNull(competitions.cupRules)));
}

interface SetMissingCupRulesProps {
  db: Transaction;
  cupId: string;
  cupRules: CupRules;
}

export async function setMissingCupRules({
  db,
  cupId,
  cupRules,
}: SetMissingCupRulesProps): Promise<void> {
  await db
    .update(competitions)
    .set({ cupRules })
    .where(and(eq(competitions.id, cupId), isNull(competitions.cupRules)));
}

export type CupWithRulesRow = Pick<Competition, "id" | "name" | "cupRules">;

interface GetCupForRulesUpdateProps {
  db: Transaction;
  seasonId: string;
  cupId: string;
}

// The lock waits for a prize of the cup that is being paid, and the next ones wait for the update.
export async function getCupForRulesUpdate({
  db,
  seasonId,
  cupId,
}: GetCupForRulesUpdateProps): Promise<CupWithRulesRow | null> {
  const rows = await db
    .select({ id: competitions.id, name: competitions.name, cupRules: competitions.cupRules })
    .from(competitions)
    .where(
      and(
        eq(competitions.id, cupId),
        eq(competitions.seasonId, seasonId),
        eq(competitions.type, "cup")
      )
    )
    .for("no key update");

  return rows[0] ?? null;
}

interface GetStoredCupRulesForPayoutProps {
  db: Transaction;
  cupId: string;
}

// The lock makes an update of the rules wait until the prize is paid (see getCupForRulesUpdate).
export async function getStoredCupRulesForPayout({
  db,
  cupId,
}: GetStoredCupRulesForPayoutProps): Promise<Competition["cupRules"]> {
  const [cup] = await db
    .select({ cupRules: competitions.cupRules })
    .from(competitions)
    .where(eq(competitions.id, cupId))
    .for("share");

  return cup.cupRules;
}

interface UpdateCupRulesProps {
  db: Transaction;
  cupId: string;
  cupRules: CupRules;
}

export async function updateCupRules({ db, cupId, cupRules }: UpdateCupRulesProps): Promise<void> {
  await db.update(competitions).set({ cupRules }).where(eq(competitions.id, cupId));
}

export type FinishedCupRow = Pick<
  Match,
  "competitionId" | "clubHomeId" | "clubAwayId" | "winnerClubId"
> & {
  cupName: Competition["name"];
  cupRules: Competition["cupRules"];
  seasonId: Competition["seasonId"];
  thirdPlaceClubId: Match["winnerClubId"]; // null when the cup has no third-place match
};

interface ListFinishedCupsProps {
  db: Transaction | DbClient;
  seasonId?: string; // Every season when omitted
}

// A cup is finished when its final and its third-place match (if it has one) are finished. The clubs
// and the winner of each row are the ones of the final.
export async function listFinishedCups({
  db,
  seasonId,
}: ListFinishedCupsProps): Promise<FinishedCupRow[]> {
  const thirdPlaceMatches = alias(matches, "third_place_matches");

  return db
    .select({
      competitionId: matches.competitionId,
      cupName: competitions.name,
      cupRules: competitions.cupRules,
      seasonId: competitions.seasonId,
      clubHomeId: matches.clubHomeId,
      clubAwayId: matches.clubAwayId,
      winnerClubId: matches.winnerClubId,
      thirdPlaceClubId: thirdPlaceMatches.winnerClubId,
    })
    .from(matches)
    .innerJoin(cupRounds, eq(matches.cupRoundId, cupRounds.id))
    .innerJoin(competitions, eq(matches.competitionId, competitions.id))
    .leftJoin(
      thirdPlaceMatches,
      and(
        eq(thirdPlaceMatches.competitionId, matches.competitionId),
        eq(thirdPlaceMatches.isThirdPlace, true)
      )
    )
    .where(
      and(
        eq(matches.type, "cup"),
        eq(matches.isThirdPlace, false),
        eq(cupRounds.stage, FINAL_STAGE),
        eq(matches.status, "finished"),
        isNotNull(matches.winnerClubId),
        or(
          isNull(thirdPlaceMatches.id),
          and(eq(thirdPlaceMatches.status, "finished"), isNotNull(thirdPlaceMatches.winnerClubId))
        ),
        seasonId ? eq(competitions.seasonId, seasonId) : undefined
      )
    );
}

export type CupFinalRow = Pick<
  Match,
  "id" | "competitionId" | "cupRoundId" | "date" | "homeFromMatchId" | "awayFromMatchId"
>;

interface GetCupFinalBySemifinalIdForUpdateProps {
  db: Transaction;
  semifinalMatchId: string;
}

// Returns null when the match does not feed a final.
export async function getCupFinalBySemifinalIdForUpdate({
  db,
  semifinalMatchId,
}: GetCupFinalBySemifinalIdForUpdateProps): Promise<CupFinalRow | null> {
  const rows = await db
    .select({
      id: matches.id,
      competitionId: matches.competitionId,
      cupRoundId: matches.cupRoundId,
      date: matches.date,
      homeFromMatchId: matches.homeFromMatchId,
      awayFromMatchId: matches.awayFromMatchId,
    })
    .from(matches)
    .innerJoin(cupRounds, eq(matches.cupRoundId, cupRounds.id))
    .where(
      and(
        eq(cupRounds.stage, FINAL_STAGE),
        or(
          eq(matches.homeFromMatchId, semifinalMatchId),
          eq(matches.awayFromMatchId, semifinalMatchId)
        )
      )
    )
    .for("update", { of: matches });

  return rows[0] ?? null;
}

export type CupMatchResultRow = Pick<Match, "id" | "clubHomeId" | "clubAwayId" | "winnerClubId">;

interface ListCupMatchResultsByIdsProps {
  db: Transaction;
  matchIds: string[];
}

export async function listCupMatchResultsByIds({
  db,
  matchIds,
}: ListCupMatchResultsByIdsProps): Promise<CupMatchResultRow[]> {
  return db
    .select({
      id: matches.id,
      clubHomeId: matches.clubHomeId,
      clubAwayId: matches.clubAwayId,
      winnerClubId: matches.winnerClubId,
    })
    .from(matches)
    .where(inArray(matches.id, matchIds));
}

interface CreateThirdPlaceMatchIfMissingProps {
  db: Transaction;
  cupFinal: CupFinalRow;
  clubHomeId: string;
  clubAwayId: string;
}

// Stored in the round and on the date of the final. The unique index allows one per cup.
export async function createThirdPlaceMatchIfMissing({
  db,
  cupFinal,
  clubHomeId,
  clubAwayId,
}: CreateThirdPlaceMatchIfMissingProps): Promise<void> {
  await db
    .insert(matches)
    .values({
      competitionId: cupFinal.competitionId,
      cupRoundId: cupFinal.cupRoundId,
      date: cupFinal.date,
      type: "cup",
      isThirdPlace: true,
      clubHomeId,
      clubAwayId,
    })
    .onConflictDoNothing();
}

interface LockUnfinishedClubCupMatchesProps {
  db: Transaction;
  competitionId: string;
  clubId: string;
}

// The lock makes the start of the round wait, so a pending match stays pending until the commit.
export async function lockUnfinishedClubCupMatches({
  db,
  competitionId,
  clubId,
}: LockUnfinishedClubCupMatchesProps): Promise<Pick<Match, "id" | "status">[]> {
  return db
    .select({ id: matches.id, status: matches.status })
    .from(matches)
    .where(
      and(
        eq(matches.competitionId, competitionId),
        eq(matches.type, "cup"),
        ne(matches.status, "finished"),
        or(eq(matches.clubHomeId, clubId), eq(matches.clubAwayId, clubId))
      )
    )
    .for("share");
}

export type PlayerCupTitleRow = { competitionName: Competition["name"] };

interface ListPlayerCupTitlesProps {
  db: Transaction | DbClient;
  playerId: string;
}

// One row per cup won by the club that the player was in when the final started.
export async function listPlayerCupTitles({
  db,
  playerId,
}: ListPlayerCupTitlesProps): Promise<PlayerCupTitleRow[]> {
  return db
    .select({ competitionName: competitions.name })
    .from(matches)
    .innerJoin(cupRounds, eq(matches.cupRoundId, cupRounds.id))
    .innerJoin(competitions, eq(matches.competitionId, competitions.id))
    .innerJoin(
      clubMembers,
      and(
        eq(clubMembers.playerId, playerId),
        eq(clubMembers.clubId, matches.winnerClubId),
        lte(clubMembers.joinedAt, matches.date),
        or(isNull(clubMembers.leftAt), gt(clubMembers.leftAt, matches.date))
      )
    )
    .where(
      and(
        eq(matches.type, "cup"),
        eq(matches.isThirdPlace, false),
        eq(cupRounds.stage, FINAL_STAGE),
        eq(matches.status, "finished")
      )
    )
    .orderBy(asc(competitions.name));
}
