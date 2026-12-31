import { DELETED_PLAYER_NAME } from "@/config/deletedPlayer";
import { db } from "@/lib/drizzle";
import {
  getPlayerActiveClubMembershipForUpdate,
  markPlayerLeftClub,
} from "@/repositories/clubMembersRepository";
import { deleteCachedLeaderboardsWithPlayer } from "@/repositories/leaderboardRepository";
import { anonymizePlayerByUserId } from "@/repositories/playerRepository";
import { deletePlayerSavedAvatars } from "@/repositories/playerSavedAvatarsRepository";
import { anonymizeUser, deleteUserLogins } from "@/repositories/usersRepository";
import { clearGameplayPresence } from "@/services/gameplayPresenceStore";
import { disconnectPlayerSockets } from "@/sockets/emitter";

interface DeleteAccountParams {
  userId: string;
}

/**
 * A soft delete: the rows and their ids stay, because the history of the game and the payments need them, but
 * without what tells who the person is. See "Account deletion" in the README.
 *
 * Returns false when the account does not exist or was already deleted.
 */
export async function deleteAccount({ userId }: DeleteAccountParams): Promise<boolean> {
  const { isDeleted, playerId } = await db.transaction(async (transaction) => {
    const deletedAt = new Date();
    const isUserAnonymized = await anonymizeUser({
      db: transaction,
      userId,
      name: DELETED_PLAYER_NAME,
      // Unique, without anything of the real one. The domain ".invalid" never exists (RFC 2606).
      email: `deleted-${userId}@deleted.invalid`,
      deletedAt,
    });

    if (!isUserAnonymized) {
      return { isDeleted: false, playerId: null };
    }

    const player = await anonymizePlayerByUserId({
      db: transaction,
      userId,
      name: DELETED_PLAYER_NAME,
      deletedAt,
    });

    if (player) {
      await deletePlayerSavedAvatars({ db: transaction, playerId: player.id });

      const clubMembership = await getPlayerActiveClubMembershipForUpdate({
        db: transaction,
        playerId: player.id,
      });

      // The role ends too. A club that loses its president this way can be claimed, as after a transfer.
      if (clubMembership) {
        await markPlayerLeftClub({
          db: transaction,
          playerId: player.id,
          clubId: clubMembership.clubId,
          leftAt: deletedAt,
        });
      }
    }

    await deleteUserLogins({ db: transaction, userId });

    return { isDeleted: true, playerId: player?.id ?? null };
  });

  if (playerId) {
    await removeDeletedPlayerFromGame(playerId);
  }

  return isDeleted;
}

// The account is already deleted, so a failure here is only logged: the presence cleanup worker and the next
// snapshots of the leaderboards remove what is left.
async function removeDeletedPlayerFromGame(playerId: string): Promise<void> {
  // Sockets go first, so a heartbeat cannot put the player back online after the cleanup.
  disconnectPlayerSockets(playerId);

  const cleanups = await Promise.allSettled([
    clearGameplayPresence(playerId),
    deleteCachedLeaderboardsWithPlayer(playerId),
  ]);

  for (const cleanup of cleanups) {
    if (cleanup.status === "rejected") {
      console.error(`[account_deletion] cleanup failed playerId=${playerId}`, cleanup.reason);
    }
  }
}
