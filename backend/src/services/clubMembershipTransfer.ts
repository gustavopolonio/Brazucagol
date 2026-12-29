import { db, type Transaction } from "@/lib/drizzle";
import {
  createClubMembership,
  getPlayerActiveClubMembershipForUpdate,
  listPlayerIdsWithDueClubTransfer,
  markPlayerLeftClub,
  scheduleClubMemberTransfer,
} from "@/repositories/clubMembersRepository";
import { getClubsByIds } from "@/repositories/clubRepository";
import { getInProgressMatchByClubIdForUpdate } from "@/repositories/matchRepository";
import { createAndDeliverNotification } from "@/services/notification";

interface LockClubRoundInProgressProps {
  db: Transaction;
  clubId: string;
}

/**
 * The match lock makes the round wait for this transaction before finishing, so a transfer
 * scheduled now is always visible when scheduled transfers are applied after the round.
 */
export async function lockClubRoundInProgress({
  db,
  clubId,
}: LockClubRoundInProgressProps): Promise<boolean> {
  const inProgressMatch = await getInProgressMatchByClubIdForUpdate({ db, clubId });

  return inProgressMatch !== null;
}

interface TransferPlayerToClubProps {
  db: Transaction;
  playerId: string;
  currentClubId: string;
  destinationClubId: string;
  takesEffectNextRound: boolean;
  currentDate: Date;
}

export async function transferPlayerToClub({
  db,
  playerId,
  currentClubId,
  destinationClubId,
  takesEffectNextRound,
  currentDate,
}: TransferPlayerToClubProps): Promise<void> {
  if (takesEffectNextRound) {
    const isTransferScheduled = await scheduleClubMemberTransfer({
      db,
      playerId,
      clubId: currentClubId,
      nextClubId: destinationClubId,
    });

    if (!isTransferScheduled) {
      throw new Error("Unable to schedule club transfer.");
    }

    return;
  }

  const leftClubMembership = await markPlayerLeftClub({
    db,
    playerId,
    clubId: currentClubId,
    leftAt: currentDate,
  });

  if (!leftClubMembership) {
    throw new Error("Unable to leave current club.");
  }

  await createClubMembership({
    db,
    playerId,
    clubId: destinationClubId,
    role: "player",
  });
}

type AppliedClubTransfer = {
  playerId: string;
  previousClubId: string;
  newClubId: string;
};

async function applyScheduledClubTransfer(playerId: string): Promise<AppliedClubTransfer | null> {
  return db.transaction(async (transaction) => {
    const clubMembership = await getPlayerActiveClubMembershipForUpdate({
      db: transaction,
      playerId,
    });

    if (!clubMembership?.nextClubId) {
      // Idempotency: another worker already applied this transfer.
      return null;
    }

    await transferPlayerToClub({
      db: transaction,
      playerId,
      currentClubId: clubMembership.clubId,
      destinationClubId: clubMembership.nextClubId,
      takesEffectNextRound: false,
      currentDate: new Date(),
    });

    console.log(
      `[club_transfer] apply_scheduled_transfer playerId=${playerId} previousClubId=${clubMembership.clubId} newClubId=${clubMembership.nextClubId}`
    );

    return {
      playerId,
      previousClubId: clubMembership.clubId,
      newClubId: clubMembership.nextClubId,
    };
  });
}

async function notifyAppliedClubTransfer({
  playerId,
  previousClubId,
  newClubId,
}: AppliedClubTransfer): Promise<void> {
  try {
    const [newClub] = await getClubsByIds([newClubId]);

    await createAndDeliverNotification({
      playerId,
      type: "system",
      payload: {
        message: `You are now a player of ${newClub.name}.`,
        previousClubId,
        newClubId,
        newClubName: newClub.name,
      },
    });
  } catch (error) {
    // The player already moved, so a failed notification must not count as a failed transfer.
    console.error(`[club_transfer] transfer notification failed playerId=${playerId}`, error);
  }
}

export async function applyScheduledClubTransfers(): Promise<void> {
  const playerIds = await listPlayerIdsWithDueClubTransfer({ db });

  for (const playerId of playerIds) {
    try {
      const appliedTransfer = await applyScheduledClubTransfer(playerId);

      if (appliedTransfer) {
        await notifyAppliedClubTransfer(appliedTransfer);
      }
    } catch (error) {
      // One failed transfer must not stop the rounds; it is retried once the club is not playing.
      console.error(`[club_transfer] scheduled transfer failed playerId=${playerId}`, error);
    }
  }
}
