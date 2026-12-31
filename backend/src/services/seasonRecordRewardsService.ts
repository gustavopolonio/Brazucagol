import { type SeasonRecordType } from "@/db/schema";
import { db } from "@/lib/drizzle";
import { incrementPlayerCoins } from "@/repositories/playerRepository";
import { upsertPlayerItemQuantityIncrease } from "@/repositories/playerItemsRepository";
import {
  listSeasonRecordHoldersByRecordId,
  type SeasonRecordHolderPlayerRow,
} from "@/repositories/seasonRecordHoldersRepository";
import { getSeasonRecord } from "@/repositories/seasonRecordsRepository";
import { tryCreateRewardPayout } from "@/repositories/rewardPayoutsRepository";
import { getStoreItemByTypeAndDurationSeconds } from "@/repositories/storeItemsRepository";
import { unlockAchievementForPlayers } from "@/services/achievements";
import { getPlayerPrizeVipExpiry, toItemLot } from "@/services/itemLots";
import { createAndDeliverNotificationsBestEffort } from "@/services/notification";

type SeasonRecordReward = {
  vipDurationSeconds: number;
  vipQuantity: number;
  coinReward: number;
};

const SEASON_RECORD_REWARD_BY_TYPE: Record<SeasonRecordType, SeasonRecordReward> = {
  hour_goals: {
    vipDurationSeconds: 24 * 60 * 60,
    vipQuantity: 1,
    coinReward: 10000,
  },
  round_goals: {
    vipDurationSeconds: 24 * 60 * 60,
    vipQuantity: 2,
    coinReward: 20000,
  },
};

const SEASON_RECORD_REWARD_REASON: Record<SeasonRecordType, string> = {
  hour_goals: "season_hour_record_reward",
  round_goals: "season_round_record_reward",
};

export interface ProcessSeasonRecordRewardsParams {
  seasonId: string;
  type: SeasonRecordType;
}

export interface ProcessSeasonRecordRewardsResult {
  seasonId: string;
  type: SeasonRecordType;
  rewardedPlayersCount: number;
  // False when there was nobody to reward, so no reward_payouts row exists.
  isPaid: boolean;
}

export async function processSeasonRecordRewards({
  seasonId,
  type,
}: ProcessSeasonRecordRewardsParams): Promise<ProcessSeasonRecordRewardsResult> {
  const seasonRecord = await getSeasonRecord({
    db,
    seasonId,
    type,
  });

  if (!seasonRecord) {
    return {
      seasonId,
      type,
      rewardedPlayersCount: 0,
      isPaid: false,
    };
  }

  const recordHolders = await listSeasonRecordHoldersByRecordId({
    db,
    recordId: seasonRecord.id,
  });

  if (recordHolders.length === 0) {
    return {
      seasonId,
      type,
      rewardedPlayersCount: 0,
      isPaid: false,
    };
  }

  const reward = SEASON_RECORD_REWARD_BY_TYPE[type];
  const rewardReason = SEASON_RECORD_REWARD_REASON[type];

  const vipExpiry = getPlayerPrizeVipExpiry(new Date());
  const rewardedPlayers = await db.transaction(async (transaction) => {
    const isPayoutCreated = await tryCreateRewardPayout({
      db: transaction,
      type: "season_record",
      periodKey: `${seasonId}:${type}`,
    });

    if (!isPayoutCreated) {
      console.log(`[season_record_reward] already paid seasonId=${seasonId} type=${type}`);
      return [];
    }

    const vipItem = await getStoreItemByTypeAndDurationSeconds({
      db: transaction,
      itemType: "vip",
      durationSeconds: reward.vipDurationSeconds,
    });

    if (!vipItem) {
      throw new Error(`VIP reward item not found for season record type ${type}.`);
    }

    const paidRecordHolders: SeasonRecordHolderPlayerRow[] = [];

    for (const recordHolder of recordHolders) {
      const updatedPlayerCoins = await incrementPlayerCoins({
        db: transaction,
        playerId: recordHolder.playerId,
        amount: reward.coinReward,
      });

      // The player was deleted. The other record holders are still paid.
      if (!updatedPlayerCoins) {
        console.warn(
          `[season_record_reward] skipped deleted player seasonId=${seasonId} type=${type} playerId=${recordHolder.playerId}`
        );
        continue;
      }

      await upsertPlayerItemQuantityIncrease({
        db: transaction,
        playerId: recordHolder.playerId,
        itemId: vipItem.id,
        quantityToIncrease: reward.vipQuantity,
        expiry: vipExpiry,
      });

      paidRecordHolders.push(recordHolder);
    }

    return paidRecordHolders.map((recordHolder) => ({
      playerId: recordHolder.playerId,
      vipItemId: vipItem.id,
    }));
  });

  await createAndDeliverNotificationsBestEffort(
    rewardedPlayers.flatMap((rewardedPlayer) => [
      {
        playerId: rewardedPlayer.playerId,
        type: "vip_received",
        payload: {
          itemId: rewardedPlayer.vipItemId,
          quantity: reward.vipQuantity,
          lots: [toItemLot({ ...vipExpiry, quantity: reward.vipQuantity })],
          reason: rewardReason,
          seasonId,
          recordType: type,
          recordValue: seasonRecord.recordValue,
        },
      },
      {
        playerId: rewardedPlayer.playerId,
        type: "system",
        payload: {
          message: "Season record reward received.",
          reason: rewardReason,
          seasonId,
          recordType: type,
          recordValue: seasonRecord.recordValue,
          coinReward: reward.coinReward,
          vipDurationSeconds: reward.vipDurationSeconds,
          vipQuantity: reward.vipQuantity,
        },
      },
    ])
  );

  await unlockAchievementForPlayers(
    rewardedPlayers.map((rewardedPlayer) => rewardedPlayer.playerId),
    "season_record_holder"
  );

  console.log(
    `[season_record_reward] processed seasonId=${seasonId} type=${type} rewardedPlayersCount=${rewardedPlayers.length}`
  );

  return {
    seasonId,
    type,
    rewardedPlayersCount: rewardedPlayers.length,
    isPaid: true,
  };
}
