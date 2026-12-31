import {
  INVITE_REWARD_VIP_DURATION_SECONDS,
  INVITE_REWARD_VIP_QUANTITY,
  MAX_INVITE_REWARDS,
} from "@/config/invites";
import { type StoreItem } from "@/db/schema";
import { db, type Transaction } from "@/lib/drizzle";
import { NEVER_EXPIRES } from "@/repositories/itemLots";
import { countPlayerInvites, tryCreatePlayerInvite } from "@/repositories/playerInvitesRepository";
import { upsertPlayerItemQuantityIncrease } from "@/repositories/playerItemsRepository";
import {
  createPlayerNotification,
  type PlayerNotificationRow,
} from "@/repositories/playerNotificationsRepository";
import {
  assignPlayerInviteCode,
  getPlayerByInviteCodeForUpdate,
  getPlayerInviteCodeByUserId,
} from "@/repositories/playerRepository";
import { getStoreItemByTypeAndDurationSeconds } from "@/repositories/storeItemsRepository";
import { toItemLot } from "@/services/itemLots";
import { getEmailFingerprint } from "@/utils/emailFingerprint";
import { generateInviteCode, isInviteCode } from "@/utils/inviteCode";

export const INVITE_REWARD_REASON = "invite_reward";

interface GetLoggedPlayerInviteParams {
  userId: string;
}

/** The code is created the first time that it is asked for, and never changes. */
export async function getLoggedPlayerInvite({ userId }: GetLoggedPlayerInviteParams) {
  const player = await getPlayerInviteCodeByUserId({ db, userId });

  if (!player) {
    throw new Error("Player not found.");
  }

  const [code, { invitedCount, rewardedCount }] = await Promise.all([
    player.inviteCode ??
      assignPlayerInviteCode({ db, playerId: player.id, inviteCode: generateInviteCode() }),
    countPlayerInvites({ db, inviterPlayerId: player.id }),
  ]);

  // Deleted after the first query
  if (!code) {
    throw new Error("Player not found.");
  }

  return { code, invitedCount, rewardedCount, maxRewards: MAX_INVITE_REWARDS };
}

interface RegisterPlayerInviteParams {
  transaction: Transaction;
  /** What the client sent, not checked. */
  inviteCode: string | undefined;
  invitedPlayerId: string;
  invitedUserId: string;
  invitedUserEmail: string;
}

/**
 * Must run in the transaction that creates the invited player: they are saved together, so a retry never
 * gives a second reward. It is the last thing there, because it locks the inviter until the end.
 *
 * A code that gives no invite is ignored, so it never stops the creation. So is an e-mail that was already
 * invited, as when a player deletes the account and creates it again. Returns the notification of the
 * reward, to be published after the commit, or `null` when the inviter got nothing.
 */
export async function registerPlayerInvite({
  transaction,
  inviteCode,
  invitedPlayerId,
  invitedUserId,
  invitedUserEmail,
}: RegisterPlayerInviteParams): Promise<PlayerNotificationRow | null> {
  if (!inviteCode || !isInviteCode(inviteCode)) {
    return null;
  }

  // The lock makes the invites of one player wait for each other, so each one counts the rewards of the
  // ones before it and the limit is never exceeded.
  const inviter = await getPlayerByInviteCodeForUpdate({ db: transaction, inviteCode });

  if (!inviter || inviter.userId === invitedUserId) {
    return null;
  }

  const { rewardedCount } = await countPlayerInvites({
    db: transaction,
    inviterPlayerId: inviter.id,
  });
  const vipItem = rewardedCount < MAX_INVITE_REWARDS ? await findRewardVipItem(transaction) : null;

  const isInviteCreated = await tryCreatePlayerInvite({
    db: transaction,
    inviterPlayerId: inviter.id,
    invitedPlayerId,
    invitedEmailFingerprint: getEmailFingerprint(invitedUserEmail),
    rewardedAt: vipItem ? new Date() : null,
  });

  return isInviteCreated && vipItem
    ? giveInviteReward({ transaction, playerId: inviter.id, vipItem })
    : null;
}

async function findRewardVipItem(transaction: Transaction): Promise<Pick<StoreItem, "id"> | null> {
  const vipItem = await getStoreItemByTypeAndDurationSeconds({
    db: transaction,
    itemType: "vip",
    durationSeconds: INVITE_REWARD_VIP_DURATION_SECONDS,
  });

  if (!vipItem) {
    console.error(
      "[invite] VIP item not found in store_items. Invite recorded without the reward."
    );
  }

  return vipItem;
}

interface GiveInviteRewardParams {
  transaction: Transaction;
  playerId: string;
  vipItem: Pick<StoreItem, "id">;
}

async function giveInviteReward({
  transaction,
  playerId,
  vipItem,
}: GiveInviteRewardParams): Promise<PlayerNotificationRow> {
  await upsertPlayerItemQuantityIncrease({
    db: transaction,
    playerId,
    itemId: vipItem.id,
    quantityToIncrease: INVITE_REWARD_VIP_QUANTITY,
    expiry: NEVER_EXPIRES,
  });

  return createPlayerNotification({
    db: transaction,
    playerId,
    type: "vip_received",
    payload: {
      itemId: vipItem.id,
      quantity: INVITE_REWARD_VIP_QUANTITY,
      lots: [toItemLot({ ...NEVER_EXPIRES, quantity: INVITE_REWARD_VIP_QUANTITY })],
      vipDurationSeconds: INVITE_REWARD_VIP_DURATION_SECONDS,
      reason: INVITE_REWARD_REASON,
    },
  });
}
