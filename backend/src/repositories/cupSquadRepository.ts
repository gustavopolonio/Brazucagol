import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { competitions, cupSquadPlayers, players, type Competition, type Player } from "@/db/schema";
import { Transaction } from "@/lib/drizzle";

type DbClient = (typeof import("@/lib/drizzle"))["db"];

export type SquadCompetitionRow = Pick<Competition, "id" | "type" | "name" | "cupRules">;
export type CupSquadPlayerRow = Pick<Player, "id" | "name">;

interface GetSquadCompetitionByIdProps {
  db: Transaction | DbClient;
  competitionId: string;
}

export async function getSquadCompetitionById({
  db,
  competitionId,
}: GetSquadCompetitionByIdProps): Promise<SquadCompetitionRow | null> {
  const rows = await db
    .select({
      id: competitions.id,
      type: competitions.type,
      name: competitions.name,
      cupRules: competitions.cupRules,
    })
    .from(competitions)
    .where(eq(competitions.id, competitionId))
    .limit(1);

  return rows[0] ?? null;
}

interface ListCupSquadPlayersProps {
  db: Transaction | DbClient;
  competitionId: string;
  clubId: string;
}

// Deleting an account removes the player from the squads (markPlayerLeftClub). The filter only makes
// sure that the name of a deleted player is never listed.
export async function listCupSquadPlayers({
  db,
  competitionId,
  clubId,
}: ListCupSquadPlayersProps): Promise<CupSquadPlayerRow[]> {
  return db
    .select({ id: players.id, name: players.name })
    .from(cupSquadPlayers)
    .innerJoin(players, eq(cupSquadPlayers.playerId, players.id))
    .where(
      and(
        eq(cupSquadPlayers.competitionId, competitionId),
        eq(cupSquadPlayers.clubId, clubId),
        isNull(players.deletedAt)
      )
    )
    .orderBy(asc(players.name));
}

interface ReplaceCupSquadPlayersProps {
  db: Transaction;
  competitionId: string;
  clubId: string;
  playerIds: string[];
}

export async function replaceCupSquadPlayers({
  db,
  competitionId,
  clubId,
  playerIds,
}: ReplaceCupSquadPlayersProps): Promise<void> {
  await db
    .delete(cupSquadPlayers)
    .where(
      and(eq(cupSquadPlayers.competitionId, competitionId), eq(cupSquadPlayers.clubId, clubId))
    );

  if (playerIds.length === 0) {
    return;
  }

  await db
    .insert(cupSquadPlayers)
    .values(playerIds.map((playerId) => ({ competitionId, clubId, playerId })));
}

interface RemovePlayerFromClubCupSquadsProps {
  db: Transaction;
  playerId: string;
  clubId: string;
}

export async function removePlayerFromClubCupSquads({
  db,
  playerId,
  clubId,
}: RemovePlayerFromClubCupSquadsProps): Promise<void> {
  await db
    .delete(cupSquadPlayers)
    .where(and(eq(cupSquadPlayers.playerId, playerId), eq(cupSquadPlayers.clubId, clubId)));
}

export type CupSquadGoalContext = Pick<Competition, "cupRules"> & {
  cupName: Competition["name"];
  squadSize: number;
  isPlayerInSquad: boolean;
};

interface GetCupSquadGoalContextProps {
  db: Transaction;
  competitionId: string;
  clubId: string;
  playerId: string;
}

// Runs on every goal of a cup match: one query that reads the competition by primary key and the
// squad of the club (at most 11 entries) from the unique index.
export async function getCupSquadGoalContext({
  db,
  competitionId,
  clubId,
  playerId,
}: GetCupSquadGoalContextProps): Promise<CupSquadGoalContext | null> {
  const rows = await db
    .select({
      cupName: competitions.name,
      cupRules: competitions.cupRules,
      squadSize: sql<number>`count(${cupSquadPlayers.playerId})::int`,
      isPlayerInSquad: sql<boolean>`coalesce(bool_or(${cupSquadPlayers.playerId} = ${playerId}), false)`,
    })
    .from(competitions)
    .leftJoin(
      cupSquadPlayers,
      and(eq(cupSquadPlayers.competitionId, competitions.id), eq(cupSquadPlayers.clubId, clubId))
    )
    .where(eq(competitions.id, competitionId))
    .groupBy(competitions.id);

  return rows[0] ?? null;
}
