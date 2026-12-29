import { db } from "@/lib/drizzle";
import { listActiveClubMemberPlayerIdsByRoles } from "@/repositories/clubMembersRepository";
import { CLUB_LEADER_ROLES } from "@/services/clubAccess";
import {
  createAndDeliverNotification,
  type CreateNotificationParams,
} from "@/services/notification";

interface NotifyClubLeadersProps extends Omit<CreateNotificationParams, "playerId"> {
  clubId: string;
  notifyPlayer?: (params: CreateNotificationParams) => Promise<unknown>;
}

export async function notifyClubLeaders({
  clubId,
  type,
  payload,
  notifyPlayer = createAndDeliverNotification,
}: NotifyClubLeadersProps): Promise<void> {
  const leaderPlayerIds = await listActiveClubMemberPlayerIdsByRoles({
    db,
    clubId,
    roles: CLUB_LEADER_ROLES,
  });

  await Promise.all(leaderPlayerIds.map((playerId) => notifyPlayer({ playerId, type, payload })));
}
