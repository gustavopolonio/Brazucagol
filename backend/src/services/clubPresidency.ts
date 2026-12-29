import { db } from "@/lib/drizzle";
import {
  assignClubMemberRole,
  getActivePresidentByClubIdForUpdate,
  getClubMembershipByPlayerAndClubForUpdate,
  lockActiveClubMembersByClubId,
  type ClubRoleValue,
} from "@/repositories/clubMembersRepository";
import { getPlayerById } from "@/repositories/playerRepository";
import { isPlayerInactiveForPresidency } from "@/services/presidentActivity";
import { unlockAchievement } from "@/services/achievements";
import { isVipActive } from "@/utils/gameplay";

export type ClubPresidencyChangeResult = {
  changed: boolean;
  clubId: string;
  playerId?: string;
};

function logRoleChange({
  clubId,
  playerId,
  previousRole,
  nextRole,
  reason,
}: {
  clubId: string;
  playerId: string;
  previousRole: ClubRoleValue;
  nextRole: ClubRoleValue;
  reason: string;
}) {
  console.log(
    `[club_presidency] role_changed clubId=${clubId} playerId=${playerId} previousRole=${previousRole} nextRole=${nextRole} reason=${reason}`
  );
}

export async function claimPresidency(
  playerId: string,
  clubId: string
): Promise<ClubPresidencyChangeResult> {
  const claimResult = await db.transaction(async (transaction) => {
    await lockActiveClubMembersByClubId({ db: transaction, clubId });

    const clubMembership = await getClubMembershipByPlayerAndClubForUpdate({
      db: transaction,
      playerId,
      clubId,
    });

    if (!clubMembership) {
      throw new Error("Player does not belong to this club.");
    }

    // A player who is leaving cannot hold a role in the old club while waiting for the round to end.
    if (clubMembership.nextClubId) {
      throw new Error("Player already has a scheduled transfer.");
    }

    const player = await getPlayerById({ db: transaction, playerId });
    if (!player) {
      throw new Error("Player not found.");
    }

    const currentDate = new Date();
    if (!isVipActive(player.vipExpiresAt, currentDate)) {
      throw new Error("Player needs an active VIP to claim presidency.");
    }

    const activePresident = await getActivePresidentByClubIdForUpdate({
      db: transaction,
      clubId,
    });

    if (activePresident) {
      throw new Error("Club already has a president.");
    }

    const isInactive = await isPlayerInactiveForPresidency({
      db: transaction,
      playerId,
      playerCreatedAt: player.createdAt,
    });

    if (isInactive) {
      throw new Error(
        "Player has been inactive for too many days with rounds to claim presidency."
      );
    }

    const updatedClubMember = await assignClubMemberRole({
      db: transaction,
      playerId,
      clubId,
      role: "president",
    });

    if (!updatedClubMember) {
      throw new Error("Unable to assign presidency role.");
    }

    logRoleChange({
      clubId,
      playerId,
      previousRole: clubMembership.role,
      nextRole: "president",
      reason: "claim_presidency",
    });

    return {
      changed: true,
      clubId,
      playerId,
    };
  });

  await unlockAchievement(playerId, "became_president");

  return claimResult;
}

export async function makePresidencyAvailable(
  actorPlayerId: string,
  clubId: string,
  reason: string
): Promise<ClubPresidencyChangeResult> {
  return db.transaction(async (transaction) => {
    await lockActiveClubMembersByClubId({ db: transaction, clubId });

    const actorMembership = await getClubMembershipByPlayerAndClubForUpdate({
      db: transaction,
      playerId: actorPlayerId,
      clubId,
    });

    if (!actorMembership) {
      throw new Error("Actor player does not belong to this club.");
    }

    if (actorMembership.role !== "president") {
      throw new Error("Only the current president can make presidency available.");
    }

    const updatedClubMember = await assignClubMemberRole({
      db: transaction,
      playerId: actorPlayerId,
      clubId,
      role: "player",
    });

    if (!updatedClubMember) {
      throw new Error("Unable to remove president role.");
    }

    logRoleChange({
      clubId,
      playerId: actorPlayerId,
      previousRole: "president",
      nextRole: "player",
      reason,
    });

    return {
      changed: true,
      clubId,
      playerId: actorPlayerId,
    };
  });
}

export async function removeInactivePresident(
  playerId: string,
  clubId: string,
  reason: string
): Promise<ClubPresidencyChangeResult> {
  return db.transaction(async (transaction) => {
    await lockActiveClubMembersByClubId({ db: transaction, clubId });

    const clubMembership = await getClubMembershipByPlayerAndClubForUpdate({
      db: transaction,
      playerId,
      clubId,
    });

    if (!clubMembership) {
      return {
        changed: false,
        clubId,
        playerId,
      };
    }

    if (clubMembership.role !== "president") {
      return {
        changed: false,
        clubId,
        playerId,
      };
    }

    const updatedClubMember = await assignClubMemberRole({
      db: transaction,
      playerId,
      clubId,
      role: "player",
    });

    if (!updatedClubMember) {
      return {
        changed: false,
        clubId,
        playerId,
      };
    }

    logRoleChange({
      clubId,
      playerId,
      previousRole: "president",
      nextRole: "player",
      reason,
    });

    return {
      changed: true,
      clubId,
      playerId,
    };
  });
}
