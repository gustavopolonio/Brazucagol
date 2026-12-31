import { and, asc, eq, sql } from "drizzle-orm";
import { playerSavedAvatars, type PlayerSavedAvatar } from "@/db/schema";
import { Transaction } from "@/lib/drizzle";
import { type PlayerAvatarConfig } from "@/utils/avatarConfig";

export type PlayerSavedAvatarRow = Pick<PlayerSavedAvatar, "id" | "name" | "config" | "createdAt">;

type DbClient = (typeof import("@/lib/drizzle"))["db"];

const playerSavedAvatarColumns = {
  id: playerSavedAvatars.id,
  name: playerSavedAvatars.name,
  config: playerSavedAvatars.config,
  createdAt: playerSavedAvatars.createdAt,
};

interface ListPlayerSavedAvatarsProps {
  db: Transaction | DbClient;
  playerId: string;
}

export async function listPlayerSavedAvatars({
  db,
  playerId,
}: ListPlayerSavedAvatarsProps): Promise<PlayerSavedAvatarRow[]> {
  return db
    .select(playerSavedAvatarColumns)
    .from(playerSavedAvatars)
    .where(eq(playerSavedAvatars.playerId, playerId))
    .orderBy(asc(playerSavedAvatars.createdAt), asc(playerSavedAvatars.id));
}

interface CountPlayerSavedAvatarsProps {
  db: Transaction | DbClient;
  playerId: string;
}

export async function countPlayerSavedAvatars({
  db,
  playerId,
}: CountPlayerSavedAvatarsProps): Promise<number> {
  const rows = await db
    .select({ savedAvatarsCount: sql<number>`count(*)::int` })
    .from(playerSavedAvatars)
    .where(eq(playerSavedAvatars.playerId, playerId));

  return rows[0]?.savedAvatarsCount ?? 0;
}

interface GetPlayerSavedAvatarByIdProps {
  db: Transaction | DbClient;
  playerId: string;
  avatarId: string;
}

export async function getPlayerSavedAvatarById({
  db,
  playerId,
  avatarId,
}: GetPlayerSavedAvatarByIdProps): Promise<PlayerSavedAvatarRow | null> {
  const rows = await db
    .select(playerSavedAvatarColumns)
    .from(playerSavedAvatars)
    .where(and(eq(playerSavedAvatars.id, avatarId), eq(playerSavedAvatars.playerId, playerId)))
    .limit(1);

  return rows[0] ?? null;
}

interface GetPlayerSavedAvatarByNameProps {
  db: Transaction | DbClient;
  playerId: string;
  name: string;
}

export async function getPlayerSavedAvatarByName({
  db,
  playerId,
  name,
}: GetPlayerSavedAvatarByNameProps): Promise<PlayerSavedAvatarRow | null> {
  const rows = await db
    .select(playerSavedAvatarColumns)
    .from(playerSavedAvatars)
    .where(and(eq(playerSavedAvatars.playerId, playerId), eq(playerSavedAvatars.name, name)))
    .limit(1);

  return rows[0] ?? null;
}

interface CreatePlayerSavedAvatarProps {
  db: Transaction;
  playerId: string;
  name: string;
  config: PlayerAvatarConfig;
}

export async function createPlayerSavedAvatar({
  db,
  playerId,
  name,
  config,
}: CreatePlayerSavedAvatarProps): Promise<PlayerSavedAvatarRow> {
  const rows = await db
    .insert(playerSavedAvatars)
    .values({ playerId, name, config })
    .returning(playerSavedAvatarColumns);

  return rows[0];
}

interface UpdatePlayerSavedAvatarProps {
  db: Transaction;
  playerId: string;
  avatarId: string;
  name?: string;
  config?: PlayerAvatarConfig;
}

export async function updatePlayerSavedAvatar({
  db,
  playerId,
  avatarId,
  name,
  config,
}: UpdatePlayerSavedAvatarProps): Promise<PlayerSavedAvatarRow | null> {
  const rows = await db
    .update(playerSavedAvatars)
    .set({ name, config })
    .where(and(eq(playerSavedAvatars.id, avatarId), eq(playerSavedAvatars.playerId, playerId)))
    .returning(playerSavedAvatarColumns);

  return rows[0] ?? null;
}

interface DeletePlayerSavedAvatarProps {
  db: Transaction | DbClient;
  playerId: string;
  avatarId: string;
}

export async function deletePlayerSavedAvatar({
  db,
  playerId,
  avatarId,
}: DeletePlayerSavedAvatarProps): Promise<boolean> {
  const rows = await db
    .delete(playerSavedAvatars)
    .where(and(eq(playerSavedAvatars.id, avatarId), eq(playerSavedAvatars.playerId, playerId)))
    .returning({ id: playerSavedAvatars.id });

  return rows.length > 0;
}

interface DeletePlayerSavedAvatarsProps {
  db: Transaction;
  playerId: string;
}

/** Deletes all of them. */
export async function deletePlayerSavedAvatars({
  db,
  playerId,
}: DeletePlayerSavedAvatarsProps): Promise<void> {
  await db.delete(playerSavedAvatars).where(eq(playerSavedAvatars.playerId, playerId));
}
