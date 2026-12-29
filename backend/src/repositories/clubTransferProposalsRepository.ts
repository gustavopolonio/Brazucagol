import { and, asc, count, desc, eq, gt, isNull, lt, sql } from "drizzle-orm";
import {
  clubs,
  clubTransferProposals,
  players,
  type Club,
  type ClubTransferProposalStatus,
  type ClubTransferProposal,
  type Player,
} from "@/db/schema";
import { Transaction } from "@/lib/drizzle";
import {
  parseNullableRawSqlTimestamp,
  parseRawSqlTimestamp,
  type RawSqlRow,
} from "@/utils/rawSqlRow";

type DbClient = (typeof import("@/lib/drizzle"))["db"];

export type ClubTransferProposalRow = Pick<
  ClubTransferProposal,
  | "id"
  | "proposerClubId"
  | "targetPlayerCurrentClubId"
  | "actorPlayerId"
  | "targetPlayerId"
  | "transferPassItemId"
  | "status"
  | "expiresAt"
  | "createdAt"
  | "resolvedAt"
>;

export type ExpiredPendingClubTransferProposalRow = Pick<
  ClubTransferProposal,
  | "id"
  | "actorPlayerId"
  | "targetPlayerId"
  | "transferPassItemId"
  | "expiresAt"
  | "status"
  | "resolvedAt"
>;

function mapRawClubTransferProposalRow(
  row: RawSqlRow<ClubTransferProposalRow>
): ClubTransferProposalRow {
  return {
    ...row,
    expiresAt: parseRawSqlTimestamp(row.expiresAt),
    createdAt: parseRawSqlTimestamp(row.createdAt),
    resolvedAt: parseNullableRawSqlTimestamp(row.resolvedAt),
  };
}

interface ListExpiredPendingClubTransferProposalsProps {
  db: Transaction | DbClient;
  currentDate: Date;
  limit?: number;
}

interface ListPendingIncomingClubTransferProposalsByTargetPlayerIdProps {
  db: Transaction | DbClient;
  targetPlayerId: string;
  currentDate: Date;
}

export async function listExpiredPendingClubTransferProposals({
  db,
  currentDate,
  limit = 500,
}: ListExpiredPendingClubTransferProposalsProps): Promise<ExpiredPendingClubTransferProposalRow[]> {
  return db
    .select({
      id: clubTransferProposals.id,
      actorPlayerId: clubTransferProposals.actorPlayerId,
      targetPlayerId: clubTransferProposals.targetPlayerId,
      transferPassItemId: clubTransferProposals.transferPassItemId,
      expiresAt: clubTransferProposals.expiresAt,
      status: clubTransferProposals.status,
      resolvedAt: clubTransferProposals.resolvedAt,
    })
    .from(clubTransferProposals)
    .where(
      and(
        eq(clubTransferProposals.status, "pending"),
        isNull(clubTransferProposals.resolvedAt),
        lt(clubTransferProposals.expiresAt, currentDate)
      )
    )
    .orderBy(asc(clubTransferProposals.expiresAt))
    .limit(limit);
}

interface PendingIncomingProposalsFilter {
  targetPlayerId: string;
  currentDate: Date;
}

function buildPendingIncomingProposalsFilter({
  targetPlayerId,
  currentDate,
}: PendingIncomingProposalsFilter) {
  return and(
    eq(clubTransferProposals.targetPlayerId, targetPlayerId),
    eq(clubTransferProposals.status, "pending"),
    isNull(clubTransferProposals.resolvedAt),
    gt(clubTransferProposals.expiresAt, currentDate)
  );
}

export async function listPendingIncomingClubTransferProposalsByTargetPlayerId({
  db,
  targetPlayerId,
  currentDate,
}: ListPendingIncomingClubTransferProposalsByTargetPlayerIdProps): Promise<
  ClubTransferProposalRow[]
> {
  return db
    .select({
      id: clubTransferProposals.id,
      proposerClubId: clubTransferProposals.proposerClubId,
      targetPlayerCurrentClubId: clubTransferProposals.targetPlayerCurrentClubId,
      actorPlayerId: clubTransferProposals.actorPlayerId,
      targetPlayerId: clubTransferProposals.targetPlayerId,
      transferPassItemId: clubTransferProposals.transferPassItemId,
      status: clubTransferProposals.status,
      expiresAt: clubTransferProposals.expiresAt,
      createdAt: clubTransferProposals.createdAt,
      resolvedAt: clubTransferProposals.resolvedAt,
    })
    .from(clubTransferProposals)
    .where(buildPendingIncomingProposalsFilter({ targetPlayerId, currentDate }))
    .orderBy(desc(clubTransferProposals.createdAt), desc(clubTransferProposals.id));
}

export type IncomingClubTransferProposalRow = Pick<
  ClubTransferProposal,
  "id" | "createdAt" | "expiresAt"
> & {
  proposerClub: Pick<Club, "id" | "name" | "logoUrl">;
};

interface ListPendingIncomingClubTransferProposalsWithClubProps {
  db: Transaction | DbClient;
  targetPlayerId: string;
  currentDate: Date;
  limit: number;
  offset: number;
}

export async function listPendingIncomingClubTransferProposalsWithClub({
  db,
  targetPlayerId,
  currentDate,
  limit,
  offset,
}: ListPendingIncomingClubTransferProposalsWithClubProps): Promise<
  IncomingClubTransferProposalRow[]
> {
  return db
    .select({
      id: clubTransferProposals.id,
      createdAt: clubTransferProposals.createdAt,
      expiresAt: clubTransferProposals.expiresAt,
      proposerClub: { id: clubs.id, name: clubs.name, logoUrl: clubs.logoUrl },
    })
    .from(clubTransferProposals)
    .innerJoin(clubs, eq(clubTransferProposals.proposerClubId, clubs.id))
    .where(buildPendingIncomingProposalsFilter({ targetPlayerId, currentDate }))
    .orderBy(desc(clubTransferProposals.createdAt), desc(clubTransferProposals.id))
    .limit(limit)
    .offset(offset);
}

interface CountPendingIncomingClubTransferProposalsProps {
  db: Transaction | DbClient;
  targetPlayerId: string;
  currentDate: Date;
}

export async function countPendingIncomingClubTransferProposals({
  db,
  targetPlayerId,
  currentDate,
}: CountPendingIncomingClubTransferProposalsProps): Promise<number> {
  const [result] = await db
    .select({ total: count() })
    .from(clubTransferProposals)
    .where(buildPendingIncomingProposalsFilter({ targetPlayerId, currentDate }));

  return result.total;
}

export type SentClubTransferProposalRow = Pick<
  ClubTransferProposal,
  "id" | "status" | "createdAt" | "expiresAt"
> & {
  targetPlayer: Pick<Player, "id" | "name">;
};

interface ListSentClubTransferProposalsProps {
  db: Transaction | DbClient;
  proposerClubId: string;
  limit: number;
  offset: number;
}

export async function listSentClubTransferProposals({
  db,
  proposerClubId,
  limit,
  offset,
}: ListSentClubTransferProposalsProps): Promise<SentClubTransferProposalRow[]> {
  return db
    .select({
      id: clubTransferProposals.id,
      status: clubTransferProposals.status,
      createdAt: clubTransferProposals.createdAt,
      expiresAt: clubTransferProposals.expiresAt,
      targetPlayer: { id: players.id, name: players.name },
    })
    .from(clubTransferProposals)
    .innerJoin(players, eq(clubTransferProposals.targetPlayerId, players.id))
    .where(eq(clubTransferProposals.proposerClubId, proposerClubId))
    .orderBy(desc(clubTransferProposals.createdAt), desc(clubTransferProposals.id))
    .limit(limit)
    .offset(offset);
}

interface CountSentClubTransferProposalsProps {
  db: Transaction | DbClient;
  proposerClubId: string;
}

export async function countSentClubTransferProposals({
  db,
  proposerClubId,
}: CountSentClubTransferProposalsProps): Promise<number> {
  const [result] = await db
    .select({ total: count() })
    .from(clubTransferProposals)
    .where(eq(clubTransferProposals.proposerClubId, proposerClubId));

  return result.total;
}

interface CreateClubTransferProposalProps {
  db: Transaction;
  proposerClubId: string;
  targetPlayerCurrentClubId: string;
  actorPlayerId: string;
  targetPlayerId: string;
  transferPassItemId: string;
  expiresAt: Date;
}

export async function createClubTransferProposal({
  db,
  proposerClubId,
  targetPlayerCurrentClubId,
  actorPlayerId,
  targetPlayerId,
  transferPassItemId,
  expiresAt,
}: CreateClubTransferProposalProps): Promise<ClubTransferProposalRow> {
  const rows = await db
    .insert(clubTransferProposals)
    .values({
      proposerClubId,
      targetPlayerCurrentClubId,
      actorPlayerId,
      targetPlayerId,
      transferPassItemId,
      status: "pending",
      expiresAt,
    })
    .returning({
      id: clubTransferProposals.id,
      proposerClubId: clubTransferProposals.proposerClubId,
      targetPlayerCurrentClubId: clubTransferProposals.targetPlayerCurrentClubId,
      actorPlayerId: clubTransferProposals.actorPlayerId,
      targetPlayerId: clubTransferProposals.targetPlayerId,
      transferPassItemId: clubTransferProposals.transferPassItemId,
      status: clubTransferProposals.status,
      expiresAt: clubTransferProposals.expiresAt,
      createdAt: clubTransferProposals.createdAt,
      resolvedAt: clubTransferProposals.resolvedAt,
    });

  return rows[0];
}

interface HasPendingClubTransferProposalProps {
  db: Transaction;
  proposerClubId: string;
  targetPlayerId: string;
}

export async function hasPendingClubTransferProposal({
  db,
  proposerClubId,
  targetPlayerId,
}: HasPendingClubTransferProposalProps): Promise<boolean> {
  const rows = await db
    .select({ id: clubTransferProposals.id })
    .from(clubTransferProposals)
    .where(
      and(
        eq(clubTransferProposals.proposerClubId, proposerClubId),
        eq(clubTransferProposals.targetPlayerId, targetPlayerId),
        eq(clubTransferProposals.status, "pending")
      )
    )
    .limit(1);

  return rows.length > 0;
}

interface GetClubTransferProposalByIdForUpdateProps {
  db: Transaction;
  proposalId: string;
}

interface GetClubTransferProposalByIdProps {
  db: Transaction | DbClient;
  proposalId: string;
}

export async function getClubTransferProposalById({
  db,
  proposalId,
}: GetClubTransferProposalByIdProps): Promise<ClubTransferProposalRow | null> {
  const rows = await db
    .select({
      id: clubTransferProposals.id,
      proposerClubId: clubTransferProposals.proposerClubId,
      targetPlayerCurrentClubId: clubTransferProposals.targetPlayerCurrentClubId,
      actorPlayerId: clubTransferProposals.actorPlayerId,
      targetPlayerId: clubTransferProposals.targetPlayerId,
      transferPassItemId: clubTransferProposals.transferPassItemId,
      status: clubTransferProposals.status,
      expiresAt: clubTransferProposals.expiresAt,
      createdAt: clubTransferProposals.createdAt,
      resolvedAt: clubTransferProposals.resolvedAt,
    })
    .from(clubTransferProposals)
    .where(eq(clubTransferProposals.id, proposalId))
    .limit(1);

  return rows[0] ?? null;
}

export async function getClubTransferProposalByIdForUpdate({
  db,
  proposalId,
}: GetClubTransferProposalByIdForUpdateProps): Promise<ClubTransferProposalRow | null> {
  const result = await db.execute(sql`
    select
      ${clubTransferProposals.id} as "id",
      ${clubTransferProposals.proposerClubId} as "proposerClubId",
      ${clubTransferProposals.targetPlayerCurrentClubId} as "targetPlayerCurrentClubId",
      ${clubTransferProposals.actorPlayerId} as "actorPlayerId",
      ${clubTransferProposals.targetPlayerId} as "targetPlayerId",
      ${clubTransferProposals.transferPassItemId} as "transferPassItemId",
      ${clubTransferProposals.status} as "status",
      ${clubTransferProposals.expiresAt} as "expiresAt",
      ${clubTransferProposals.createdAt} as "createdAt",
      ${clubTransferProposals.resolvedAt} as "resolvedAt"
    from ${clubTransferProposals}
    where ${clubTransferProposals.id} = ${proposalId}
    limit 1
    for update
  `);

  const row = result.rows[0] as RawSqlRow<ClubTransferProposalRow> | undefined;

  return row ? mapRawClubTransferProposalRow(row) : null;
}

interface ListPendingClubTransferProposalsByTargetPlayerIdForUpdateProps {
  db: Transaction;
  targetPlayerId: string;
}

export async function listPendingClubTransferProposalsByTargetPlayerIdForUpdate({
  db,
  targetPlayerId,
}: ListPendingClubTransferProposalsByTargetPlayerIdForUpdateProps): Promise<
  ClubTransferProposalRow[]
> {
  // Fixed club order: callers refund in this order, so concurrent refunds cannot deadlock.
  const result = await db.execute(sql`
    select
      ${clubTransferProposals.id} as "id",
      ${clubTransferProposals.proposerClubId} as "proposerClubId",
      ${clubTransferProposals.targetPlayerCurrentClubId} as "targetPlayerCurrentClubId",
      ${clubTransferProposals.actorPlayerId} as "actorPlayerId",
      ${clubTransferProposals.targetPlayerId} as "targetPlayerId",
      ${clubTransferProposals.transferPassItemId} as "transferPassItemId",
      ${clubTransferProposals.status} as "status",
      ${clubTransferProposals.expiresAt} as "expiresAt",
      ${clubTransferProposals.createdAt} as "createdAt",
      ${clubTransferProposals.resolvedAt} as "resolvedAt"
    from ${clubTransferProposals}
    where ${clubTransferProposals.targetPlayerId} = ${targetPlayerId}
      and ${clubTransferProposals.status} = 'pending'
      and ${clubTransferProposals.resolvedAt} is null
    order by ${clubTransferProposals.proposerClubId}, ${clubTransferProposals.id}
    for update
  `);

  const rows = result.rows as RawSqlRow<ClubTransferProposalRow>[];

  return rows.map(mapRawClubTransferProposalRow);
}

interface ResolveClubTransferProposalProps {
  db: Transaction;
  proposalId: string;
  status: Exclude<ClubTransferProposalStatus, "pending">;
  resolvedAt: Date;
}

export async function resolveClubTransferProposal({
  db,
  proposalId,
  status,
  resolvedAt,
}: ResolveClubTransferProposalProps): Promise<ClubTransferProposalRow | null> {
  const rows = await db
    .update(clubTransferProposals)
    .set({
      status,
      resolvedAt,
    })
    .where(
      and(
        eq(clubTransferProposals.id, proposalId),
        eq(clubTransferProposals.status, "pending"),
        isNull(clubTransferProposals.resolvedAt)
      )
    )
    .returning({
      id: clubTransferProposals.id,
      proposerClubId: clubTransferProposals.proposerClubId,
      targetPlayerCurrentClubId: clubTransferProposals.targetPlayerCurrentClubId,
      actorPlayerId: clubTransferProposals.actorPlayerId,
      targetPlayerId: clubTransferProposals.targetPlayerId,
      transferPassItemId: clubTransferProposals.transferPassItemId,
      status: clubTransferProposals.status,
      expiresAt: clubTransferProposals.expiresAt,
      createdAt: clubTransferProposals.createdAt,
      resolvedAt: clubTransferProposals.resolvedAt,
    });

  return rows[0] ?? null;
}
