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

type TryCreatePlayerInviteProps = {
  db: Transaction;
  invitedEmailFingerprint: string;
} & Required<Pick<NewPlayerInvite, "inviterPlayerId" | "invitedPlayerId" | "rewardedAt">>;

// Returns false when the e-mail was already invited, by anybody. A concurrent creation with the same e-mail
// waits here until the other transaction commits (then gets false) or rolls back (then gets true).
export async function tryCreatePlayerInvite({
  db,
  ...playerInvite
}: TryCreatePlayerInviteProps): Promise<boolean> {
  const rows = await db
    .insert(playerInvites)
    .values(playerInvite)
    .onConflictDoNothing({ target: playerInvites.invitedEmailFingerprint })
    .returning({ id: playerInvites.id });

  return rows.length > 0;
}
