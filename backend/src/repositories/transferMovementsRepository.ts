import { and, asc, desc, eq, gt, isNotNull, isNull, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { clubMembers, clubs, players, type Club, type Player } from "@/db/schema";
import { type Transaction } from "@/lib/drizzle";

type DbClient = (typeof import("@/lib/drizzle"))["db"];
type TransferMovementClubRow = Pick<Club, "id" | "name" | "logoUrl">;

export type TransferMovementRow = {
  player: Pick<Player, "id" | "name">;
  fromClub: TransferMovementClubRow;
  toClub: TransferMovementClubRow;
  transferredAt: Date;
  tookEffectNextRound: boolean;
};

interface ListLatestTransferMovementsProps {
  db: Transaction | DbClient;
  limit: number;
}

/**
 * A completed transfer is a membership the player left (`left_at` is when the transfer took effect)
 * followed by the next membership of the same player. This excludes:
 * - scheduled transfers: until they are applied, the player has not left the current club;
 * - deleted accounts: they leave the club without joining another one.
 */
export async function listLatestTransferMovements({
  db,
  limit,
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
      player: { id: players.id, name: players.name },
      fromClub: { id: fromClubs.id, name: fromClubs.name, logoUrl: fromClubs.logoUrl },
      toClub: { id: toClubs.id, name: toClubs.name, logoUrl: toClubs.logoUrl },
      // Never null because of the filter below
      transferredAt: sql<Date>`${clubMembers.leftAt}`.mapWith(clubMembers.leftAt),
      // Only a transfer that waited for the round to end sets `next_club_id`, and leaving keeps it
      tookEffectNextRound: sql<boolean>`${clubMembers.nextClubId} is not null`,
    })
    .from(clubMembers)
    .innerJoinLateral(nextMembership, sql`true`)
    .innerJoin(players, eq(clubMembers.playerId, players.id))
    .innerJoin(fromClubs, eq(clubMembers.clubId, fromClubs.id))
    .innerJoin(toClubs, eq(nextMembership.clubId, toClubs.id))
    .where(and(isNotNull(clubMembers.leftAt), isNull(players.deletedAt)))
    .orderBy(desc(clubMembers.leftAt), desc(clubMembers.id))
    .limit(limit);
}
