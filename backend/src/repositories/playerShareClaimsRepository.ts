import { and, asc, count, desc, eq, sql } from "drizzle-orm";
import {
  players,
  playerShareClaims,
  type Player,
  type PlayerShareClaim,
  type ShareClaimStatus,
} from "@/db/schema";
import { Transaction } from "@/lib/drizzle";

type DbClient = (typeof import("@/lib/drizzle"))["db"];

// Without the admin who reviewed it, which the player must not know
export type PlayerShareClaimRow = Pick<
  PlayerShareClaim,
  "id" | "network" | "instagramHandle" | "status" | "rejectReason" | "createdAt" | "reviewedAt"
>;

const shareClaimColumns = {
  id: playerShareClaims.id,
  network: playerShareClaims.network,
  instagramHandle: playerShareClaims.instagramHandle,
  status: playerShareClaims.status,
  rejectReason: playerShareClaims.rejectReason,
  createdAt: playerShareClaims.createdAt,
  reviewedAt: playerShareClaims.reviewedAt,
};

interface GetCurrentShareClaimProps {
  db: Transaction | DbClient;
  playerId: string;
}

/** The pending or approved claim of the player or, without one, the last that was rejected. */
export async function getCurrentShareClaim({
  db,
  playerId,
}: GetCurrentShareClaimProps): Promise<PlayerShareClaimRow | null> {
  const rows = await db
    .select(shareClaimColumns)
    .from(playerShareClaims)
    .where(eq(playerShareClaims.playerId, playerId))
    .orderBy(
      sql`${playerShareClaims.status} = 'rejected'`,
      desc(playerShareClaims.createdAt),
      desc(playerShareClaims.id)
    )
    .limit(1);

  return rows[0] ?? null;
}

interface TryCreateShareClaimProps {
  db: Transaction;
  playerId: string;
  instagramHandle: string;
}

/** Returns null when an unique index refuses it: the player or the Instagram account has another claim. */
export async function tryCreateShareClaim({
  db,
  playerId,
  instagramHandle,
}: TryCreateShareClaimProps): Promise<PlayerShareClaimRow | null> {
  const rows = await db
    .insert(playerShareClaims)
    .values({ playerId, instagramHandle })
    .onConflictDoNothing()
    .returning(shareClaimColumns);

  return rows[0] ?? null;
}

interface GetShareClaimStatusProps {
  db: Transaction | DbClient;
  shareClaimId: string;
}

export async function getShareClaimStatus({
  db,
  shareClaimId,
}: GetShareClaimStatusProps): Promise<ShareClaimStatus | null> {
  const rows = await db
    .select({ status: playerShareClaims.status })
    .from(playerShareClaims)
    .where(eq(playerShareClaims.id, shareClaimId))
    .limit(1);

  return rows[0]?.status ?? null;
}

type ReviewPendingShareClaimProps = {
  db: Transaction | DbClient;
  shareClaimId: string;
  reviewedAt: Date;
} & (
  | { status: "approved"; adminUserId: string; rejectReason: null }
  // Without an admin when the account of the player was deleted
  | { status: "rejected"; adminUserId: string | null; rejectReason: string }
);

/**
 * Every change of status goes through here. Returns null when the claim is not pending. A concurrent review of
 * the same claim waits here until the other transaction commits (then gets null) or rolls back (then does it).
 */
export async function reviewPendingShareClaim({
  db,
  shareClaimId,
  adminUserId,
  ...review
}: ReviewPendingShareClaimProps): Promise<Pick<PlayerShareClaim, "id" | "playerId"> | null> {
  const rows = await db
    .update(playerShareClaims)
    .set({ ...review, reviewedBy: adminUserId })
    .where(and(eq(playerShareClaims.id, shareClaimId), eq(playerShareClaims.status, "pending")))
    .returning({ id: playerShareClaims.id, playerId: playerShareClaims.playerId });

  return rows[0] ?? null;
}

interface ReplaceShareClaimsInstagramHandleProps {
  db: Transaction;
  playerId: string;
  instagramHandle: string;
}

/** In every claim of the player, whatever its status. */
export async function replaceShareClaimsInstagramHandle({
  db,
  playerId,
  instagramHandle,
}: ReplaceShareClaimsInstagramHandleProps): Promise<void> {
  await db
    .update(playerShareClaims)
    .set({ instagramHandle })
    .where(eq(playerShareClaims.playerId, playerId));
}

export type AdminShareClaimRow = PlayerShareClaimRow & {
  player: Pick<Player, "id" | "name" | "deletedAt">;
};

interface ShareClaimsFilterProps {
  status?: ShareClaimStatus;
}

function matchesFilter({ status }: ShareClaimsFilterProps) {
  return status ? eq(playerShareClaims.status, status) : undefined;
}

interface ListShareClaimsForAdminProps extends ShareClaimsFilterProps {
  db: DbClient;
  limit: number;
  offset: number;
}

/** First the pending ones, from the oldest, and then the others, from the last review. */
export async function listShareClaimsForAdmin({
  db,
  limit,
  offset,
  ...filter
}: ListShareClaimsForAdminProps): Promise<AdminShareClaimRow[]> {
  return db
    .select({
      ...shareClaimColumns,
      player: { id: players.id, name: players.name, deletedAt: players.deletedAt },
    })
    .from(playerShareClaims)
    .innerJoin(players, eq(playerShareClaims.playerId, players.id))
    .where(matchesFilter(filter))
    .orderBy(
      // Only the pending ones have no review
      sql`${playerShareClaims.reviewedAt} desc nulls first`,
      asc(playerShareClaims.createdAt),
      asc(playerShareClaims.id)
    )
    .limit(limit)
    .offset(offset);
}

export async function countShareClaimsForAdmin({
  db,
  ...filter
}: ShareClaimsFilterProps & { db: DbClient }): Promise<number> {
  const [{ total }] = await db
    .select({ total: count() })
    .from(playerShareClaims)
    .where(matchesFilter(filter));

  return total;
}
