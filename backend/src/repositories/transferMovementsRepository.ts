import { and, asc, desc, eq, gt, isNotNull, isNull, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { clubMembers, clubs, players, type Club, type Player } from "@/db/schema";
import { type Transaction } from "@/lib/drizzle";

type DbClient = (typeof import("@/lib/drizzle"))["db"];
type TransferMovementClubRow = Pick<Club, "id" | "name" | "logoUrl">;

export type TransferMovementRow = {
  player: Pick<Player, "id" | "name" | "deletedAt">;
  fromClub: TransferMovementClubRow;
  toClub: TransferMovementClubRow;
  transferredAt: Date;
  tookEffectNextRound: boolean;
};

interface ListLatestTransferMovementsProps {
  db: Transaction | DbClient;
  limit: number;
  playerId?: string; // Every player when omitted
}

/**
 * A completed transfer is a membership the player left (`left_at` is when the transfer took effect)
 * followed by the next membership of the same player. It relies on these invariants of `club_members`:
 * - `left_at` is only set when the player really leaves: a scheduled transfer keeps the membership open
 *   until it is applied, so it is not listed before;
 * - a left membership without a next one is not a transfer: the account was deleted, which leaves the
 *   club without joining another. The earlier transfers of that player are still listed;
 * - `next_club_id` is only set by a scheduled transfer and is never cleared on a left membership.
 *
 * It is a history, so deleted players and soft-deleted clubs are returned too. The clubs keep their
 * name; the caller must hide the name of the deleted players.
 */
export async function listLatestTransferMovements({
  db,
  limit,
  playerId,
}: ListLatestTransferMovementsProps): Promise<TransferMovementRow[]> {
  const nextClubMembers = alias(clubMembers, "next_club_members");
  const fromClubs = alias(clubs, "from_clubs");
  const toClubs = alias(clubs, "to_clubs");

  // The memberships of a player are ordered by `left_at`; the active one (null) is the last.
  const nextMembership = db
    .select({ clubId: nextClubMembers.clubId })
    .from(nextClubMembers)
    .where(
      and(
        eq(nextClubMembers.playerId, clubMembers.playerId),
        or(isNull(nextClubMembers.leftAt), gt(nextClubMembers.leftAt, clubMembers.leftAt))
      )
    )
    .orderBy(asc(nextClubMembers.leftAt))
    .limit(1)
    .as("next_membership");

  return db
    .select({
      player: { id: players.id, name: players.name, deletedAt: players.deletedAt },
      fromClub: { id: fromClubs.id, name: fromClubs.name, logoUrl: fromClubs.logoUrl },
      toClub: { id: toClubs.id, name: toClubs.name, logoUrl: toClubs.logoUrl },
      // Never null because of the filter below
      transferredAt: sql<Date>`${clubMembers.leftAt}`.mapWith(clubMembers.leftAt),
      tookEffectNextRound: sql<boolean>`${clubMembers.nextClubId} is not null`,
    })
    .from(clubMembers)
    .innerJoinLateral(nextMembership, sql`true`)
    .innerJoin(players, eq(clubMembers.playerId, players.id))
    .innerJoin(fromClubs, eq(clubMembers.clubId, fromClubs.id))
    .innerJoin(toClubs, eq(nextMembership.clubId, toClubs.id))
    .where(
      and(isNotNull(clubMembers.leftAt), playerId ? eq(clubMembers.playerId, playerId) : undefined)
    )
    .orderBy(desc(clubMembers.leftAt), desc(clubMembers.id))
    .limit(limit);
}
