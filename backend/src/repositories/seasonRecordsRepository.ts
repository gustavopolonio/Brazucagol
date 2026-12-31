import { and, asc, eq, isNull } from "drizzle-orm";
import {
  clubMembers,
  clubs,
  players,
  seasonRecordHolders,
  seasonRecords,
  type Club,
  type Player,
  type SeasonRecord,
  type SeasonRecordType,
} from "@/db/schema";
import { Transaction } from "@/lib/drizzle";

type DbClient = (typeof import("@/lib/drizzle"))["db"];

export type SeasonRecordRow = Pick<SeasonRecord, "id" | "recordValue">;

interface GetSeasonRecordProps {
  db: Transaction | DbClient;
  seasonId: string;
  type: SeasonRecordType;
}

export async function getSeasonRecord({
  db,
  seasonId,
  type,
}: GetSeasonRecordProps): Promise<SeasonRecordRow | null> {
  const rows = await db
    .select({
      id: seasonRecords.id,
      recordValue: seasonRecords.recordValue,
    })
    .from(seasonRecords)
    .where(and(eq(seasonRecords.seasonId, seasonId), eq(seasonRecords.type, type)))
    .limit(1);

  return rows[0] ?? null;
}

interface GetSeasonRecordForUpdateProps {
  db: Transaction;
  seasonId: string;
  type: SeasonRecordType;
}

export async function getSeasonRecordForUpdate({
  db,
  seasonId,
  type,
}: GetSeasonRecordForUpdateProps): Promise<SeasonRecordRow | null> {
  const rows = await db
    .select({
      id: seasonRecords.id,
      recordValue: seasonRecords.recordValue,
    })
    .from(seasonRecords)
    .where(and(eq(seasonRecords.seasonId, seasonId), eq(seasonRecords.type, type)))
    .limit(1)
    .for("update");

  return rows[0] ?? null;
}

interface CreateSeasonRecordIfMissingProps {
  db: Transaction | DbClient;
  seasonId: string;
  type: SeasonRecordType;
  recordValue: number;
}

export async function createSeasonRecordIfMissing({
  db,
  seasonId,
  type,
  recordValue,
}: CreateSeasonRecordIfMissingProps): Promise<void> {
  await db
    .insert(seasonRecords)
    .values({
      seasonId,
      type,
      recordValue,
    })
    .onConflictDoNothing({
      target: [seasonRecords.seasonId, seasonRecords.type],
    });
}

interface UpdateSeasonRecordValueProps {
  db: Transaction | DbClient;
  recordId: string;
  newValue: number;
}

export async function updateSeasonRecordValue({
  db,
  recordId,
  newValue,
}: UpdateSeasonRecordValueProps): Promise<void> {
  await db
    .update(seasonRecords)
    .set({ recordValue: newValue })
    .where(eq(seasonRecords.id, recordId));
}

interface ClearSeasonRecordHoldersProps {
  db: Transaction | DbClient;
  recordId: string;
}

export async function clearSeasonRecordHolders({
  db,
  recordId,
}: ClearSeasonRecordHoldersProps): Promise<void> {
  await db.delete(seasonRecordHolders).where(eq(seasonRecordHolders.seasonRecordId, recordId));
}

export type SeasonRecordHolderRow = Pick<SeasonRecord, "type" | "recordValue" | "updatedAt"> & {
  player: Pick<Player, "id" | "name"> | null;
  club: Pick<Club, "id" | "name" | "logoUrl"> | null;
};

interface ListSeasonRecordsWithHoldersProps {
  db: Transaction | DbClient;
  seasonId: string;
}

// One row per record holder, with the club the holder plays for now. A record whose holders deleted
// their accounts is still returned, with a single row without player.
export async function listSeasonRecordsWithHolders({
  db,
  seasonId,
}: ListSeasonRecordsWithHoldersProps): Promise<SeasonRecordHolderRow[]> {
  const activeHolders = db
    .select({
      seasonRecordId: seasonRecordHolders.seasonRecordId,
      playerId: players.id,
    })
    .from(seasonRecordHolders)
    .innerJoin(players, eq(seasonRecordHolders.playerId, players.id))
    .where(isNull(players.deletedAt))
    .as("active_holders");

  return db
    .select({
      type: seasonRecords.type,
      recordValue: seasonRecords.recordValue,
      updatedAt: seasonRecords.updatedAt,
      player: { id: players.id, name: players.name },
      club: { id: clubs.id, name: clubs.name, logoUrl: clubs.logoUrl },
    })
    .from(seasonRecords)
    .leftJoin(activeHolders, eq(activeHolders.seasonRecordId, seasonRecords.id))
    .leftJoin(players, eq(players.id, activeHolders.playerId))
    .leftJoin(clubMembers, and(eq(clubMembers.playerId, players.id), isNull(clubMembers.leftAt)))
    .leftJoin(clubs, and(eq(clubMembers.clubId, clubs.id), isNull(clubs.deletedAt)))
    .where(eq(seasonRecords.seasonId, seasonId))
    .orderBy(asc(seasonRecords.type), asc(players.name));
}
