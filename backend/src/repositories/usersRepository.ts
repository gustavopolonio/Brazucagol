import { and, eq, isNull } from "drizzle-orm";
import { accounts, sessions, users, type User } from "@/db/schema";
import { Transaction } from "@/lib/drizzle";

type AnonymizeUserProps = {
  db: Transaction;
  userId: string;
  deletedAt: Date;
} & Pick<User, "name" | "email">;

// Returns false when the user does not exist or was already deleted. A concurrent deletion waits here until
// the other transaction ends.
export async function anonymizeUser({
  db,
  userId,
  name,
  email,
  deletedAt,
}: AnonymizeUserProps): Promise<boolean> {
  const rows = await db
    .update(users)
    .set({ name, email, image: null, hasPlayer: false, deletedAt })
    .where(and(eq(users.id, userId), isNull(users.deletedAt)))
    .returning({ id: users.id });

  return rows.length > 0;
}

interface LockUserAgainstDeletionProps {
  db: Transaction;
  userId: string;
}

/**
 * Until the transaction ends, the account cannot be deleted. When a deletion is already running, waits here
 * for its end. Must be called before the player is locked, because the deletion locks in this order.
 */
export async function lockUserAgainstDeletion({
  db,
  userId,
}: LockUserAgainstDeletionProps): Promise<void> {
  await db.select({ id: users.id }).from(users).where(eq(users.id, userId)).for("share");
}

interface DeleteUserLoginsProps {
  db: Transaction;
  userId: string;
}

/** Deletes the sessions, with their IP addresses, and the linked accounts, such as the one of Google. */
export async function deleteUserLogins({ db, userId }: DeleteUserLoginsProps): Promise<void> {
  await db.delete(sessions).where(eq(sessions.userId, userId));
  await db.delete(accounts).where(eq(accounts.userId, userId));
}
