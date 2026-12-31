import { and, asc, count, eq, gt, ilike, isNull, ne, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import {
  clubMembers,
  clubs,
  levels,
  players,
  users,
  type Club,
  type ClubMember,
  type Level,
  type Player,
  type User,
} from "@/db/schema";
import { Transaction } from "@/lib/drizzle";
import { type PlayerAvatarConfig } from "@/utils/avatarConfig";
import { buildContainsPattern } from "@/utils/searchPattern";

export type PlayerRow = Pick<Player, "id" | "level" | "vipExpiresAt" | "createdAt">;
export type PlayerIdRow = Pick<Player, "id">;
export type PlayerInviteCodeRow = Pick<Player, "id" | "inviteCode">;
export type PlayerInviterRow = Pick<Player, "id" | "userId">;
export type PlayerCoinsRow = Pick<Player, "id" | "coins">;
export type PlayerVipRow = Pick<Player, "id" | "vipExpiresAt">;
export type PlayerAvatarRow = Pick<Player, "id" | "avatar">;
export type PlayerChatMuteRow = Pick<Player, "id" | "chatMutedUntil" | "chatMuteReason">;

type DbClient = (typeof import("@/lib/drizzle"))["db"];

// What the player can read of their own row: not why, nor by which admin, they were muted.
export const ownPlayerColumns = {
  id: players.id,
  userId: players.userId,
  name: players.name,
  level: players.level,
  coins: players.coins,
  vipExpiresAt: players.vipExpiresAt,
  avatar: players.avatar,
  chatMutedUntil: players.chatMutedUntil,
  deletedAt: players.deletedAt,
  createdAt: players.createdAt,
};

/** "Gol" and "gol" are the same name. The database compares both, like `players_name_lower_unique` does. */
export function matchesPlayerName(name: string) {
  return and(sql`lower(${players.name}) = lower(${name})`, isNull(players.deletedAt));
}

interface IsPlayerNameTakenProps {
  db: Transaction | DbClient;
  name: string;
  /** The player that asks for the name, who can change only its uppercase letters. */
  exceptPlayerId?: string;
}

export async function isPlayerNameTaken({
  db,
  name,
  exceptPlayerId,
}: IsPlayerNameTakenProps): Promise<boolean> {
  const rows = await db
    .select({ id: players.id })
    .from(players)
    .where(
      and(matchesPlayerName(name), exceptPlayerId ? ne(players.id, exceptPlayerId) : undefined)
    )
    .limit(1);

  return rows.length > 0;
}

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

interface GetPlayerInviteCodeByUserIdProps {
  db: Transaction | DbClient;
  userId: string;
}

export async function getPlayerInviteCodeByUserId({
  db,
  userId,
}: GetPlayerInviteCodeByUserIdProps): Promise<PlayerInviteCodeRow | null> {
  const rows = await db
    .select({ id: players.id, inviteCode: players.inviteCode })
    .from(players)
    .where(and(eq(players.userId, userId), isNull(players.deletedAt)))
    .limit(1);

  return rows[0] ?? null;
}

interface AssignPlayerInviteCodeProps {
  db: Transaction | DbClient;
  playerId: string;
  inviteCode: string;
}

/** Returns the code of the player, which is the one from before when another request already gave it one. */
export async function assignPlayerInviteCode({
  db,
  playerId,
  inviteCode,
}: AssignPlayerInviteCodeProps): Promise<string | null> {
  const rows = await db
    .update(players)
    .set({ inviteCode: sql`coalesce(${players.inviteCode}, ${inviteCode})` })
    .where(and(eq(players.id, playerId), isNull(players.deletedAt)))
    .returning({ inviteCode: players.inviteCode });

  return rows[0]?.inviteCode ?? null;
}

interface GetPlayerByInviteCodeForUpdateProps {
  db: Transaction;
  inviteCode: string;
}

// "no key" for the same reason as in `getPlayerVipForUpdate`.
export async function getPlayerByInviteCodeForUpdate({
  db,
  inviteCode,
}: GetPlayerByInviteCodeForUpdateProps): Promise<PlayerInviterRow | null> {
  const rows = await db
    .select({ id: players.id, userId: players.userId })
    .from(players)
    .where(and(eq(players.inviteCode, inviteCode), isNull(players.deletedAt)))
    .limit(1)
    .for("no key update");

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

// "no key": who is adding a new lot of items to the player does not wait for this lock. That could be a
// deadlock, because the activation of a VIP waits for the lots after it.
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
    for no key update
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

type AnonymizePlayerByUserIdProps = {
  db: Transaction;
  userId: string;
  deletedAt: Date;
} & Pick<Player, "name">;

// The reason of a mute is a free text of an admin, which can have the name of the player.
export async function anonymizePlayerByUserId({
  db,
  userId,
  name,
  deletedAt,
}: AnonymizePlayerByUserIdProps): Promise<PlayerIdRow | null> {
  const rows = await db
    .update(players)
    .set({ name, avatar: null, chatMuteReason: null, deletedAt })
    .where(and(eq(players.userId, userId), isNull(players.deletedAt)))
    .returning({ id: players.id });

  return rows[0] ?? null;
}

interface UpdatePlayerChatMuteProps {
  db: Transaction | DbClient;
  playerId: string;
  chatMutedUntil: Date | null;
  chatMuteReason: string | null;
  chatMutedBy: string | null;
}

export async function updatePlayerChatMute({
  db,
  playerId,
  chatMutedUntil,
  chatMuteReason,
  chatMutedBy,
}: UpdatePlayerChatMuteProps): Promise<PlayerChatMuteRow | null> {
  const rows = await db
    .update(players)
    .set({ chatMutedUntil, chatMuteReason, chatMutedBy })
    .where(and(eq(players.id, playerId), isNull(players.deletedAt)))
    .returning({
      id: players.id,
      chatMutedUntil: players.chatMutedUntil,
      chatMuteReason: players.chatMuteReason,
    });

  return rows[0] ?? null;
}

export interface ActiveChatMuteRow extends Pick<Player, "chatMutedUntil" | "chatMuteReason"> {
  player: Pick<Player, "id" | "name">;
  chatMutedBy: Pick<User, "id" | "name"> | null;
}

function buildActiveChatMutesFilter(currentDate: Date) {
  return and(isNull(players.deletedAt), gt(players.chatMutedUntil, currentDate));
}

interface ListActiveChatMutesProps {
  db: Transaction | DbClient;
  currentDate: Date;
  limit: number;
  offset: number;
}

// The mutes that end first come first
export async function listActiveChatMutes({
  db,
  currentDate,
  limit,
  offset,
}: ListActiveChatMutesProps): Promise<ActiveChatMuteRow[]> {
  return db
    .select({
      player: { id: players.id, name: players.name },
      chatMutedUntil: players.chatMutedUntil,
      chatMuteReason: players.chatMuteReason,
      chatMutedBy: { id: users.id, name: users.name },
    })
    .from(players)
    .leftJoin(users, eq(users.id, players.chatMutedBy))
    .where(buildActiveChatMutesFilter(currentDate))
    .orderBy(asc(players.chatMutedUntil), asc(players.id))
    .limit(limit)
    .offset(offset);
}

interface CountActiveChatMutesProps {
  db: Transaction | DbClient;
  currentDate: Date;
}

export async function countActiveChatMutes({
  db,
  currentDate,
}: CountActiveChatMutesProps): Promise<number> {
  const [result] = await db
    .select({ total: count() })
    .from(players)
    .where(buildActiveChatMutesFilter(currentDate));

  return result.total;
}

export interface PlayerSearchRow extends Pick<Player, "id" | "name"> {
  club: Pick<Club, "id" | "name"> | null;
}

function buildPlayerSearchFilter(search: string) {
  return and(isNull(players.deletedAt), ilike(players.name, buildContainsPattern(search)));
}

interface SearchPlayersByNameProps {
  db: Transaction | DbClient;
  search: string;
  limit: number;
  offset: number;
}

// The shortest names come first, so a player with exactly the searched name is at the top
export async function searchPlayersByName({
  db,
  search,
  limit,
  offset,
}: SearchPlayersByNameProps): Promise<PlayerSearchRow[]> {
  return db
    .select({
      id: players.id,
      name: players.name,
      club: { id: clubs.id, name: clubs.name },
    })
    .from(players)
    .leftJoin(clubMembers, and(eq(clubMembers.playerId, players.id), isNull(clubMembers.leftAt)))
    .leftJoin(clubs, eq(clubs.id, clubMembers.clubId))
    .where(buildPlayerSearchFilter(search))
    .orderBy(sql`char_length(${players.name})`, asc(players.name), asc(players.id))
    .limit(limit)
    .offset(offset);
}

interface CountPlayersByNameProps {
  db: Transaction | DbClient;
  search: string;
}

export async function countPlayersByName({ db, search }: CountPlayersByNameProps): Promise<number> {
  const [result] = await db
    .select({ total: count() })
    .from(players)
    .where(buildPlayerSearchFilter(search));

  return result.total;
}

type PlayerProfileClub = Pick<Club, "id" | "name" | "logoUrl">;

export type PlayerProfileRow = Pick<Player, "id" | "name" | "level" | "coins" | "vipExpiresAt"> & {
  club: (PlayerProfileClub & Pick<Club, "primaryColor" | "kit">) | null;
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
      club: {
        id: clubs.id,
        name: clubs.name,
        logoUrl: clubs.logoUrl,
        primaryColor: clubs.primaryColor,
        kit: clubs.kit,
      },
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

export type PublicPlayerProfileRow = Pick<
  Player,
  "id" | "name" | "avatar" | "level" | "deletedAt"
> & {
  levelName: Level["title"] | null;
  levelIconUrl: Level["iconUrl"] | null;
  club: (PlayerProfileClub & Pick<Club, "kit">) | null;
  clubRole: ClubMember["role"] | null;
};

interface GetPublicPlayerProfileByIdProps {
  db: Transaction | DbClient;
  playerId: string;
}

// Deleted players are returned too: the caller must hide who they were.
// Anyone can read these columns: never add the user, the coins, the VIP or the mute of the chat.
export async function getPublicPlayerProfileById({
  db,
  playerId,
}: GetPublicPlayerProfileByIdProps): Promise<PublicPlayerProfileRow | null> {
  const rows = await db
    .select({
      id: players.id,
      name: players.name,
      avatar: players.avatar,
      deletedAt: players.deletedAt,
      level: players.level,
      levelName: levels.title,
      levelIconUrl: levels.iconUrl,
      club: { id: clubs.id, name: clubs.name, logoUrl: clubs.logoUrl, kit: clubs.kit },
      clubRole: clubMembers.role,
    })
    .from(players)
    .leftJoin(levels, eq(players.level, levels.id))
    .leftJoin(clubMembers, and(eq(clubMembers.playerId, players.id), isNull(clubMembers.leftAt)))
    .leftJoin(clubs, and(eq(clubMembers.clubId, clubs.id), isNull(clubs.deletedAt)))
    .where(eq(players.id, playerId))
    .limit(1);

  return rows[0] ?? null;
}
