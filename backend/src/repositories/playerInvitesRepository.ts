import { count, eq } from "drizzle-orm";
import { playerInvites, type NewPlayerInvite } from "@/db/schema";
import { Transaction } from "@/lib/drizzle";

type DbClient = (typeof import("@/lib/drizzle"))["db"];

export interface PlayerInviteCounts {
  invitedCount: number;
  rewardedCount: number;
}

interface CountPlayerInvitesProps {
  db: Transaction | DbClient;
  inviterPlayerId: string;
}

export async function countPlayerInvites({
  db,
  inviterPlayerId,
}: CountPlayerInvitesProps): Promise<PlayerInviteCounts> {
  const [counts] = await db
    // `count` of a column skips the rows where it is null
    .select({ invitedCount: count(), rewardedCount: count(playerInvites.rewardedAt) })
    .from(playerInvites)
    .where(eq(playerInvites.inviterPlayerId, inviterPlayerId));

  return counts;
}

type InsertPlayerInviteProps = { db: Transaction } & Required<
  Pick<NewPlayerInvite, "inviterPlayerId" | "invitedPlayerId" | "rewardedAt">
>;

export async function insertPlayerInvite({
  db,
  ...playerInvite
}: InsertPlayerInviteProps): Promise<void> {
  await db.insert(playerInvites).values(playerInvite);
}
