import { and, eq, isNull, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { clubMembers, clubs, players, type Club, type ClubMember, type Player } from "@/db/schema";
import { Transaction } from "@/lib/drizzle";
import { type PlayerAvatarConfig } from "@/utils/avatarConfig";

export type PlayerRow = Pick<Player, "id" | "level" | "vipExpiresAt" | "createdAt">;
export type PlayerIdRow = Pick<Player, "id">;
export type PlayerCoinsRow = Pick<Player, "id" | "coins">;
export type PlayerVipRow = Pick<Player, "id" | "vipExpiresAt">;
export type PlayerAvatarRow = Pick<Player, "id" | "avatar">;
export type PlayerChatMuteRow = Pick<Player, "id" | "chatMutedUntil">;

type DbClient = (typeof import("@/lib/drizzle"))["db"];

interface GetPlayerByIdProps {
  db: Transaction | DbClient;
  playerId: string;
}

export async function getPlayerById({
  db,
  playerId,
}: GetPlayerByIdProps): Promise<PlayerRow | null> {
  const rows = await db
    .select({
      id: players.id,
      level: players.level,
      vipExpiresAt: players.vipExpiresAt,
      createdAt: players.createdAt,
    })
    .from(players)
    .where(and(eq(players.id, playerId), isNull(players.deletedAt)))
    .limit(1);

  return rows[0] ?? null;
}

interface UpdatePlayerLevelProps {
  db: Transaction;
  playerId: string;
  level: number;
}

export async function updatePlayerLevel({
  db,
  playerId,
  level,
}: UpdatePlayerLevelProps): Promise<void> {
  await db.update(players).set({ level }).where(eq(players.id, playerId));
}

interface GetPlayerIdByUserIdProps {
  db: Transaction | DbClient;
  userId: string;
}

export async function getPlayerIdByUserId({
  db,
  userId,
}: GetPlayerIdByUserIdProps): Promise<PlayerIdRow | null> {
  const rows = await db
    .select({
      id: players.id,
    })
    .from(players)
    .where(and(eq(players.userId, userId), isNull(players.deletedAt)))
    .limit(1);

  return rows[0] ?? null;
}

interface GetPlayerIdByUserIdForUpdateProps {
  db: Transaction;
  userId: string;
}

export async function getPlayerIdByUserIdForUpdate({
  db,
  userId,
}: GetPlayerIdByUserIdForUpdateProps): Promise<PlayerIdRow | null> {
  const rows = await db
    .select({
      id: players.id,
    })
    .from(players)
    .where(and(eq(players.userId, userId), isNull(players.deletedAt)))
    .limit(1)
    .for("update");

  return rows[0] ?? null;
}

interface GetPlayerAvatarByUserIdProps {
  db: Transaction | DbClient;
  userId: string;
}

export async function getPlayerAvatarByUserId({
  db,
  userId,
}: GetPlayerAvatarByUserIdProps): Promise<PlayerAvatarRow | null> {
  const rows = await db
    .select({
      id: players.id,
      avatar: players.avatar,
    })
    .from(players)
    .where(and(eq(players.userId, userId), isNull(players.deletedAt)))
    .limit(1);

  return rows[0] ?? null;
}

interface UpdatePlayerAvatarProps {
  db: Transaction | DbClient;
  playerId: string;
  avatar: PlayerAvatarConfig;
}

export async function updatePlayerAvatar({
  db,
  playerId,
  avatar,
}: UpdatePlayerAvatarProps): Promise<PlayerAvatarRow | null> {
  const rows = await db
    .update(players)
    .set({ avatar })
    .where(and(eq(players.id, playerId), isNull(players.deletedAt)))
    .returning({
      id: players.id,
      avatar: players.avatar,
    });

  return rows[0] ?? null;
}

interface GetPlayerCoinsForUpdateProps {
  db: Transaction;
  playerId: string;
}

interface GetPlayerCoinsByIdProps {
  db: Transaction | DbClient;
  playerId: string;
}

export async function getPlayerCoinsById({
  db,
  playerId,
}: GetPlayerCoinsByIdProps): Promise<PlayerCoinsRow | null> {
  const rows = await db
    .select({
      id: players.id,
      coins: players.coins,
    })
    .from(players)
    .where(and(eq(players.id, playerId), isNull(players.deletedAt)))
    .limit(1);

  return rows[0] ?? null;
}

export async function getPlayerCoinsForUpdate({
  db,
  playerId,
}: GetPlayerCoinsForUpdateProps): Promise<PlayerCoinsRow | null> {
  const result = await db.execute(sql`
    select
      ${players.id} as "id",
      ${players.coins} as "coins"
    from ${players}
    where ${players.id} = ${playerId}
      and ${players.deletedAt} is null
    limit 1
    for update
  `);

  return (result.rows[0] as PlayerCoinsRow | undefined) ?? null;
}

interface GetPlayerVipForUpdateProps {
  db: Transaction;
  playerId: string;
}

export async function getPlayerVipForUpdate({
  db,
  playerId,
}: GetPlayerVipForUpdateProps): Promise<PlayerVipRow | null> {
  const result = await db.execute(sql`
    select
      ${players.id} as "id",
      ${players.vipExpiresAt} as "vipExpiresAt"
    from ${players}
    where ${players.id} = ${playerId}
      and ${players.deletedAt} is null
    limit 1
    for update
  `);

  // Raw SQL skips the column mapping, so timestamps arrive as strings.
  const row = result.rows[0] as { id: string; vipExpiresAt: Date | string | null } | undefined;
  if (!row) {
    return null;
  }

  return {
    id: row.id,
    vipExpiresAt: row.vipExpiresAt === null ? null : new Date(row.vipExpiresAt),
  };
}

interface DecrementPlayerCoinsProps {
  db: Transaction;
  playerId: string;
  amount: number;
}

interface IncrementPlayerCoinsProps {
  db: Transaction;
  playerId: string;
  amount: number;
}

export async function decrementPlayerCoins({
  db,
  playerId,
  amount,
}: DecrementPlayerCoinsProps): Promise<PlayerCoinsRow | null> {
  const result = await db.execute(sql`
    update ${players}
    set "coins" = ${players.coins} - ${amount}
    where ${players.id} = ${playerId}
      and ${players.deletedAt} is null
      and ${players.coins} >= ${amount}
    returning
      ${players.id} as "id",
      ${players.coins} as "coins"
  `);

  return (result.rows[0] as PlayerCoinsRow | undefined) ?? null;
}

export async function incrementPlayerCoins({
  db,
  playerId,
  amount,
}: IncrementPlayerCoinsProps): Promise<PlayerCoinsRow | null> {
  const result = await db.execute(sql`
    update ${players}
    set "coins" = ${players.coins} + ${amount}
    where ${players.id} = ${playerId}
      and ${players.deletedAt} is null
    returning
      ${players.id} as "id",
      ${players.coins} as "coins"
  `);

  return (result.rows[0] as PlayerCoinsRow | undefined) ?? null;
}

interface UpdatePlayerVipExpiresAtProps {
  db: Transaction;
  playerId: string;
  vipExpiresAt: Date;
}

export async function updatePlayerVipExpiresAt({
  db,
  playerId,
  vipExpiresAt,
}: UpdatePlayerVipExpiresAtProps): Promise<PlayerVipRow | null> {
  const rows = await db
    .update(players)
    .set({ vipExpiresAt })
    .where(and(eq(players.id, playerId), isNull(players.deletedAt)))
    .returning({
      id: players.id,
      vipExpiresAt: players.vipExpiresAt,
    });

  return rows[0] ?? null;
}

interface UpdatePlayerChatMutedUntilProps {
  db: Transaction | DbClient;
  playerId: string;
  chatMutedUntil: Date | null;
}

export async function updatePlayerChatMutedUntil({
  db,
  playerId,
  chatMutedUntil,
}: UpdatePlayerChatMutedUntilProps): Promise<PlayerChatMuteRow | null> {
  const rows = await db
    .update(players)
    .set({ chatMutedUntil })
    .where(and(eq(players.id, playerId), isNull(players.deletedAt)))
    .returning({
      id: players.id,
      chatMutedUntil: players.chatMutedUntil,
    });

  return rows[0] ?? null;
}

type PlayerProfileClub = Pick<Club, "id" | "name" | "logoUrl">;

export type PlayerProfileRow = Pick<Player, "id" | "name" | "level" | "coins" | "vipExpiresAt"> & {
  club: PlayerProfileClub | null;
  clubRole: ClubMember["role"] | null;
  nextClub: PlayerProfileClub | null;
};

interface GetPlayerProfileByUserIdProps {
  db: Transaction | DbClient;
  userId: string;
}

export async function getPlayerProfileByUserId({
  db,
  userId,
}: GetPlayerProfileByUserIdProps): Promise<PlayerProfileRow | null> {
  const nextClubs = alias(clubs, "next_clubs");
  const rows = await db
    .select({
      id: players.id,
      name: players.name,
      level: players.level,
      coins: players.coins,
      vipExpiresAt: players.vipExpiresAt,
      club: { id: clubs.id, name: clubs.name, logoUrl: clubs.logoUrl },
      clubRole: clubMembers.role,
      nextClub: { id: nextClubs.id, name: nextClubs.name, logoUrl: nextClubs.logoUrl },
    })
    .from(players)
    .leftJoin(clubMembers, and(eq(clubMembers.playerId, players.id), isNull(clubMembers.leftAt)))
    .leftJoin(clubs, eq(clubMembers.clubId, clubs.id))
    .leftJoin(nextClubs, eq(clubMembers.nextClubId, nextClubs.id))
    .where(and(eq(players.userId, userId), isNull(players.deletedAt)))
    .limit(1);

  return rows[0] ?? null;
}
