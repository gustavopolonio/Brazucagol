import { db } from "@/lib/drizzle";
import { listActiveClubMemberPlayerIdsByRoles } from "@/repositories/clubMembersRepository";
import { CLUB_LEADER_ROLES } from "@/services/clubAccess";
import {
  createAndDeliverNotificationBestEffort,
  type CreateNotificationParams,
} from "@/services/notification";

interface NotifyClubLeadersProps extends Omit<CreateNotificationParams, "playerId"> {
  clubId: string;
  notifyPlayer?: (params: CreateNotificationParams) => Promise<unknown>;
}

// Never throws. Call it only after the main action is committed.
export async function notifyClubLeaders({
  clubId,
  type,
  payload,
  notifyPlayer = createAndDeliverNotificationBestEffort,
}: NotifyClubLeadersProps): Promise<void> {
  try {
    const leaderPlayerIds = await listActiveClubMemberPlayerIdsByRoles({
      db,
      clubId,
      roles: CLUB_LEADER_ROLES,
    });

    await Promise.all(leaderPlayerIds.map((playerId) => notifyPlayer({ playerId, type, payload })));
  } catch (error) {
    // The leader list itself may have failed, so the club identifies who was not notified.
    console.error(
      `[notification] failed to notify club leaders clubId=${clubId} type=${type}`,
      error
    );
  }
}
