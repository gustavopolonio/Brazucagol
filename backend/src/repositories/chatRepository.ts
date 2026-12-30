import { and, desc, eq, ilike, isNull, or, sql, type SQL } from "drizzle-orm";
import { alias, type AnyPgColumn } from "drizzle-orm/pg-core";
import {
  clubChatMessages,
  clubMembers,
  clubs,
  globalChatMessages,
  playerPrivateMessages,
  players,
} from "@/db/schema";
import { Transaction } from "@/lib/drizzle";
import { buildContainsPattern } from "@/utils/searchPattern";

type DbClient = (typeof import("@/lib/drizzle"))["db"];

const chatPlayerColumns = {
  id: players.id,
  name: players.name,
  level: players.level,
  deletedAt: players.deletedAt,
  chatMutedUntil: players.chatMutedUntil,
  clubId: clubs.id,
  clubName: clubs.name,
  clubLogoUrl: clubs.logoUrl,
};

const activeClubMembershipJoin = and(
  eq(clubMembers.playerId, players.id),
  isNull(clubMembers.leftAt)
);

export interface ChatPlayerRow {
  id: string;
  name: string;
  level: number;
  deletedAt: Date | null;
  chatMutedUntil: Date | null;
  clubId: string | null;
  clubName: string | null;
  clubLogoUrl: string | null;
}

export interface InsertedChatMessageRow {
  id: string;
  body: string;
  createdAt: Date;
}

export interface ChatMessageRow extends InsertedChatMessageRow {
  sender: ChatPlayerRow;
}

export interface AdminChatMessageRow extends ChatMessageRow {
  deletedAt: Date | null;
}

export interface AdminClubChatMessageRow extends AdminChatMessageRow {
  club: { id: string; name: string };
}

export interface PrivateChatMessageRow extends ChatMessageRow {
  recipientPlayerId: string;
  readAt: Date | null;
}

export interface PrivateConversationRow {
  player: ChatPlayerRow;
  lastMessage: {
    id: string;
    body: string;
    createdAt: Date;
    readAt: Date | null;
    senderPlayerId: string;
  };
  unreadCount: number;
}

interface GetChatPlayerByIdProps {
  db: Transaction | DbClient;
  playerId: string;
}

// Deleted players are returned too: their messages are kept.
export async function getChatPlayerById({
  db,
  playerId,
}: GetChatPlayerByIdProps): Promise<ChatPlayerRow | null> {
  const rows = await db
    .select(chatPlayerColumns)
    .from(players)
    .leftJoin(clubMembers, activeClubMembershipJoin)
    .leftJoin(clubs, eq(clubs.id, clubMembers.clubId))
    .where(eq(players.id, playerId))
    .limit(1);

  return rows[0] ?? null;
}

interface BuildBeforeMessageConditionProps {
  createdAtColumn: AnyPgColumn;
  idColumn: AnyPgColumn;
  cursorCreatedAt: SQL;
  beforeMessageId: string;
}

// The cursor is a message id and its date is read in SQL, because a JavaScript date loses the
// microseconds that order messages sent in the same millisecond. An unknown id matches no message.
function buildBeforeMessageCondition({
  createdAtColumn,
  idColumn,
  cursorCreatedAt,
  beforeMessageId,
}: BuildBeforeMessageConditionProps): SQL {
  return sql`(${createdAtColumn}, ${idColumn}) < (${cursorCreatedAt}, ${beforeMessageId}::uuid)`;
}

interface InsertGlobalChatMessageProps {
  db: Transaction | DbClient;
  senderPlayerId: string;
  body: string;
}

export async function insertGlobalChatMessage({
  db,
  senderPlayerId,
  body,
}: InsertGlobalChatMessageProps): Promise<InsertedChatMessageRow> {
  const rows = await db.insert(globalChatMessages).values({ senderPlayerId, body }).returning({
    id: globalChatMessages.id,
    body: globalChatMessages.body,
    createdAt: globalChatMessages.createdAt,
  });

  return rows[0];
}

interface ListGlobalChatMessagesProps {
  db: Transaction | DbClient;
  beforeMessageId: string | undefined;
  limit: number;
}

export async function listGlobalChatMessages({
  db,
  beforeMessageId,
  limit,
}: ListGlobalChatMessagesProps): Promise<ChatMessageRow[]> {
  const cursorMessage = alias(globalChatMessages, "cursor_message");

  return db
    .select({
      id: globalChatMessages.id,
      body: globalChatMessages.body,
      createdAt: globalChatMessages.createdAt,
      sender: chatPlayerColumns,
    })
    .from(globalChatMessages)
    .innerJoin(players, eq(players.id, globalChatMessages.senderPlayerId))
    .leftJoin(clubMembers, activeClubMembershipJoin)
    .leftJoin(clubs, eq(clubs.id, clubMembers.clubId))
    .where(
      and(
        isNull(globalChatMessages.deletedAt),
        beforeMessageId
          ? buildBeforeMessageCondition({
              createdAtColumn: globalChatMessages.createdAt,
              idColumn: globalChatMessages.id,
              cursorCreatedAt: sql`${db
                .select({ createdAt: cursorMessage.createdAt })
                .from(cursorMessage)
                .where(eq(cursorMessage.id, beforeMessageId))}`,
              beforeMessageId,
            })
          : undefined
      )
    )
    .orderBy(desc(globalChatMessages.createdAt), desc(globalChatMessages.id))
    .limit(limit);
}

interface ListGlobalChatMessagesForAdminProps extends ListGlobalChatMessagesProps {
  search: string | undefined;
}

// Includes the deleted messages
export async function listGlobalChatMessagesForAdmin({
  db,
  search,
  beforeMessageId,
  limit,
}: ListGlobalChatMessagesForAdminProps): Promise<AdminChatMessageRow[]> {
  const cursorMessage = alias(globalChatMessages, "cursor_message");

  return db
    .select({
      id: globalChatMessages.id,
      body: globalChatMessages.body,
      createdAt: globalChatMessages.createdAt,
      deletedAt: globalChatMessages.deletedAt,
      sender: chatPlayerColumns,
    })
    .from(globalChatMessages)
    .innerJoin(players, eq(players.id, globalChatMessages.senderPlayerId))
    .leftJoin(clubMembers, activeClubMembershipJoin)
    .leftJoin(clubs, eq(clubs.id, clubMembers.clubId))
    .where(
      and(
        search ? ilike(globalChatMessages.body, buildContainsPattern(search)) : undefined,
        beforeMessageId
          ? buildBeforeMessageCondition({
              createdAtColumn: globalChatMessages.createdAt,
              idColumn: globalChatMessages.id,
              cursorCreatedAt: sql`${db
                .select({ createdAt: cursorMessage.createdAt })
                .from(cursorMessage)
                .where(eq(cursorMessage.id, beforeMessageId))}`,
              beforeMessageId,
            })
          : undefined
      )
    )
    .orderBy(desc(globalChatMessages.createdAt), desc(globalChatMessages.id))
    .limit(limit);
}

interface SoftDeleteChatMessageProps {
  db: Transaction | DbClient;
  messageId: string;
  deletedBy: string;
}

export async function softDeleteGlobalChatMessage({
  db,
  messageId,
  deletedBy,
}: SoftDeleteChatMessageProps): Promise<boolean> {
  const rows = await db
    .update(globalChatMessages)
    .set({ deletedAt: new Date(), deletedBy })
    .where(and(eq(globalChatMessages.id, messageId), isNull(globalChatMessages.deletedAt)))
    .returning({ id: globalChatMessages.id });

  return rows.length > 0;
}

interface InsertClubChatMessageProps {
  db: Transaction | DbClient;
  clubId: string;
  playerId: string;
  body: string;
}

export async function insertClubChatMessage({
  db,
  clubId,
  playerId,
  body,
}: InsertClubChatMessageProps): Promise<InsertedChatMessageRow> {
  const rows = await db
    .insert(clubChatMessages)
    .values({ clubId, playerId, message: body })
    .returning({
      id: clubChatMessages.id,
      body: clubChatMessages.message,
      createdAt: clubChatMessages.createdAt,
    });

  return rows[0];
}

interface ListClubChatMessagesProps {
  db: Transaction | DbClient;
  clubId: string;
  beforeMessageId: string | undefined;
  limit: number;
}

export async function listClubChatMessages({
  db,
  clubId,
  beforeMessageId,
  limit,
}: ListClubChatMessagesProps): Promise<ChatMessageRow[]> {
  const cursorMessage = alias(clubChatMessages, "cursor_message");

  return db
    .select({
      id: clubChatMessages.id,
      body: clubChatMessages.message,
      createdAt: clubChatMessages.createdAt,
      sender: chatPlayerColumns,
    })
    .from(clubChatMessages)
    .innerJoin(players, eq(players.id, clubChatMessages.playerId))
    .leftJoin(clubMembers, activeClubMembershipJoin)
    .leftJoin(clubs, eq(clubs.id, clubMembers.clubId))
    .where(
      and(
        eq(clubChatMessages.clubId, clubId),
        isNull(clubChatMessages.deletedAt),
        beforeMessageId
          ? buildBeforeMessageCondition({
              createdAtColumn: clubChatMessages.createdAt,
              idColumn: clubChatMessages.id,
              cursorCreatedAt: sql`${db
                .select({ createdAt: cursorMessage.createdAt })
                .from(cursorMessage)
                .where(
                  and(eq(cursorMessage.id, beforeMessageId), eq(cursorMessage.clubId, clubId))
                )}`,
              beforeMessageId,
            })
          : undefined
      )
    )
    .orderBy(desc(clubChatMessages.createdAt), desc(clubChatMessages.id))
    .limit(limit);
}

interface ListClubChatMessagesForAdminProps {
  db: Transaction | DbClient;
  clubId: string | undefined;
  search: string | undefined;
  beforeMessageId: string | undefined;
  limit: number;
}

// Includes the deleted messages. Without `clubId`, lists the chats of all clubs together.
export async function listClubChatMessagesForAdmin({
  db,
  clubId,
  search,
  beforeMessageId,
  limit,
}: ListClubChatMessagesForAdminProps): Promise<AdminClubChatMessageRow[]> {
  const cursorMessage = alias(clubChatMessages, "cursor_message");
  // The sender may have changed clubs after writing the message
  const chatClubs = alias(clubs, "chat_clubs");

  return db
    .select({
      id: clubChatMessages.id,
      body: clubChatMessages.message,
      createdAt: clubChatMessages.createdAt,
      deletedAt: clubChatMessages.deletedAt,
      club: { id: chatClubs.id, name: chatClubs.name },
      sender: chatPlayerColumns,
    })
    .from(clubChatMessages)
    .innerJoin(chatClubs, eq(chatClubs.id, clubChatMessages.clubId))
    .innerJoin(players, eq(players.id, clubChatMessages.playerId))
    .leftJoin(clubMembers, activeClubMembershipJoin)
    .leftJoin(clubs, eq(clubs.id, clubMembers.clubId))
    .where(
      and(
        clubId ? eq(clubChatMessages.clubId, clubId) : undefined,
        search ? ilike(clubChatMessages.message, buildContainsPattern(search)) : undefined,
        beforeMessageId
          ? buildBeforeMessageCondition({
              createdAtColumn: clubChatMessages.createdAt,
              idColumn: clubChatMessages.id,
              cursorCreatedAt: sql`${db
                .select({ createdAt: cursorMessage.createdAt })
                .from(cursorMessage)
                .where(eq(cursorMessage.id, beforeMessageId))}`,
              beforeMessageId,
            })
          : undefined
      )
    )
    .orderBy(desc(clubChatMessages.createdAt), desc(clubChatMessages.id))
    .limit(limit);
}

export async function softDeleteClubChatMessage({
  db,
  messageId,
  deletedBy,
}: SoftDeleteChatMessageProps): Promise<boolean> {
  const rows = await db
    .update(clubChatMessages)
    .set({ deletedAt: new Date(), deletedBy })
    .where(and(eq(clubChatMessages.id, messageId), isNull(clubChatMessages.deletedAt)))
    .returning({ id: clubChatMessages.id });

  return rows.length > 0;
}

interface InsertPrivateChatMessageProps {
  db: Transaction | DbClient;
  senderPlayerId: string;
  recipientPlayerId: string;
  body: string;
}

export async function insertPrivateChatMessage({
  db,
  senderPlayerId,
  recipientPlayerId,
  body,
}: InsertPrivateChatMessageProps): Promise<InsertedChatMessageRow> {
  const rows = await db
    .insert(playerPrivateMessages)
    .values({ senderPlayerId, recipientPlayerId, body })
    .returning({
      id: playerPrivateMessages.id,
      body: playerPrivateMessages.body,
      createdAt: playerPrivateMessages.createdAt,
    });

  return rows[0];
}

interface ListPrivateChatMessagesProps {
  db: Transaction | DbClient;
  playerId: string;
  otherPlayerId: string;
  beforeMessageId: string | undefined;
  limit: number;
}

export async function listPrivateChatMessages({
  db,
  playerId,
  otherPlayerId,
  beforeMessageId,
  limit,
}: ListPrivateChatMessagesProps): Promise<PrivateChatMessageRow[]> {
  const cursorMessage = alias(playerPrivateMessages, "cursor_message");

  const buildConversationCondition = (
    messagesTable: typeof playerPrivateMessages | typeof cursorMessage
  ) =>
    or(
      and(
        eq(messagesTable.senderPlayerId, playerId),
        eq(messagesTable.recipientPlayerId, otherPlayerId)
      ),
      and(
        eq(messagesTable.senderPlayerId, otherPlayerId),
        eq(messagesTable.recipientPlayerId, playerId)
      )
    );

  return db
    .select({
      id: playerPrivateMessages.id,
      body: playerPrivateMessages.body,
      createdAt: playerPrivateMessages.createdAt,
      recipientPlayerId: playerPrivateMessages.recipientPlayerId,
      readAt: playerPrivateMessages.readAt,
      sender: chatPlayerColumns,
    })
    .from(playerPrivateMessages)
    .innerJoin(players, eq(players.id, playerPrivateMessages.senderPlayerId))
    .leftJoin(clubMembers, activeClubMembershipJoin)
    .leftJoin(clubs, eq(clubs.id, clubMembers.clubId))
    .where(
      and(
        buildConversationCondition(playerPrivateMessages),
        beforeMessageId
          ? buildBeforeMessageCondition({
              createdAtColumn: playerPrivateMessages.createdAt,
              idColumn: playerPrivateMessages.id,
              cursorCreatedAt: sql`${db
                .select({ createdAt: cursorMessage.createdAt })
                .from(cursorMessage)
                .where(
                  and(
                    eq(cursorMessage.id, beforeMessageId),
                    buildConversationCondition(cursorMessage)
                  )
                )}`,
              beforeMessageId,
            })
          : undefined
      )
    )
    .orderBy(desc(playerPrivateMessages.createdAt), desc(playerPrivateMessages.id))
    .limit(limit);
}

interface ListPrivateConversationsProps {
  db: Transaction | DbClient;
  playerId: string;
  limit: number;
}

export async function listPrivateConversations({
  db,
  playerId,
  limit,
}: ListPrivateConversationsProps): Promise<PrivateConversationRow[]> {
  const otherPlayerId = sql<string>`case
    when ${playerPrivateMessages.senderPlayerId} = ${playerId}
    then ${playerPrivateMessages.recipientPlayerId}
    else ${playerPrivateMessages.senderPlayerId}
  end`.as("other_player_id");

  const lastMessages = db
    .selectDistinctOn([otherPlayerId], {
      otherPlayerId,
      id: playerPrivateMessages.id,
      body: playerPrivateMessages.body,
      createdAt: playerPrivateMessages.createdAt,
      readAt: playerPrivateMessages.readAt,
      senderPlayerId: playerPrivateMessages.senderPlayerId,
    })
    .from(playerPrivateMessages)
    .where(
      or(
        eq(playerPrivateMessages.senderPlayerId, playerId),
        eq(playerPrivateMessages.recipientPlayerId, playerId)
      )
    )
    .orderBy(otherPlayerId, desc(playerPrivateMessages.createdAt), desc(playerPrivateMessages.id))
    .as("last_messages");

  const unreadCounts = db
    .select({
      senderPlayerId: playerPrivateMessages.senderPlayerId,
      unreadCount: sql<number>`count(*)::int`.as("unread_count"),
    })
    .from(playerPrivateMessages)
    .where(
      and(
        eq(playerPrivateMessages.recipientPlayerId, playerId),
        isNull(playerPrivateMessages.readAt)
      )
    )
    .groupBy(playerPrivateMessages.senderPlayerId)
    .as("unread_counts");

  return db
    .select({
      player: chatPlayerColumns,
      lastMessage: {
        id: lastMessages.id,
        body: lastMessages.body,
        createdAt: lastMessages.createdAt,
        readAt: lastMessages.readAt,
        senderPlayerId: lastMessages.senderPlayerId,
      },
      unreadCount: sql<number>`coalesce(${unreadCounts.unreadCount}, 0)`,
    })
    .from(lastMessages)
    .innerJoin(players, eq(players.id, lastMessages.otherPlayerId))
    .leftJoin(clubMembers, activeClubMembershipJoin)
    .leftJoin(clubs, eq(clubs.id, clubMembers.clubId))
    .leftJoin(unreadCounts, eq(unreadCounts.senderPlayerId, lastMessages.otherPlayerId))
    .orderBy(desc(lastMessages.createdAt), desc(lastMessages.id))
    .limit(limit);
}

interface MarkPrivateChatMessagesAsReadProps {
  db: Transaction | DbClient;
  recipientPlayerId: string;
  senderPlayerId: string;
  readAt: Date;
}

export async function markPrivateChatMessagesAsRead({
  db,
  recipientPlayerId,
  senderPlayerId,
  readAt,
}: MarkPrivateChatMessagesAsReadProps): Promise<number> {
  const rows = await db
    .update(playerPrivateMessages)
    .set({ readAt })
    .where(
      and(
        eq(playerPrivateMessages.recipientPlayerId, recipientPlayerId),
        eq(playerPrivateMessages.senderPlayerId, senderPlayerId),
        isNull(playerPrivateMessages.readAt)
      )
    )
    .returning({ id: playerPrivateMessages.id });

  return rows.length;
}
