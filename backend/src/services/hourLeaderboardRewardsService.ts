import { HOUR_LEADERBOARD_REWARDS } from "@/config/playerPrizes";
import { db } from "@/lib/drizzle";
import { redisClient } from "@/lib/redis";
import { evaluateRankAchievements } from "@/services/achievements";
import { getPlayerPrizeVipExpiry, toItemLot } from "@/services/itemLots";
import { createAndDeliverNotificationsBestEffort } from "@/services/notification";
import { buildHourlyLeaderboardKey } from "@/redis/keys/leaderboard";
import { incrementPlayerCoins } from "@/repositories/playerRepository";
import { upsertPlayerItemQuantityIncrease } from "@/repositories/playerItemsRepository";
import { tryCreateRewardPayout } from "@/repositories/rewardPayoutsRepository";
import { getStoreItemByTypeAndDurationSeconds } from "@/repositories/storeItemsRepository";

type HourLeaderboardWinner = {
  playerId: string;
  placement: number;
  goals: number;
};

export const HOUR_LEADERBOARD_REWARD_REASON = "hour_leaderboard_reward";
const MAX_REWARDED_HOUR_PLACEMENT = Object.keys(HOUR_LEADERBOARD_REWARDS).length;

function buildLeaderboardEntriesFromZset(
  rawEntries: string[]
): Array<{ playerId: string; goals: number }> {
  const leaderboardEntries: Array<{ playerId: string; goals: number }> = [];

  for (let index = 0; index < rawEntries.length; index += 2) {
    const playerId = rawEntries[index];
    const scoreValue = rawEntries[index + 1];

    if (!playerId || scoreValue === null) {
      continue;
    }

    const goals = Number(scoreValue);

    if (!Number.isFinite(goals)) {
      continue;
    }

    leaderboardEntries.push({
      playerId,
      goals,
    });
  }

  return leaderboardEntries;
}

function resolveHourLeaderboardWinners(
  leaderboardEntries: Array<{ playerId: string; goals: number }>
): HourLeaderboardWinner[] {
  const winners: HourLeaderboardWinner[] = [];
  let currentPlacement: number | null = null;
  let previousGoals: number | null = null;

  for (let index = 0; index < leaderboardEntries.length; index += 1) {
    const leaderboardEntry = leaderboardEntries[index];

    if (previousGoals === null || leaderboardEntry.goals !== previousGoals) {
      const nextPlacement = index + 1;

      if (nextPlacement > MAX_REWARDED_HOUR_PLACEMENT) {
        break;
      }

      currentPlacement = nextPlacement;
      previousGoals = leaderboardEntry.goals;
    }

    if (currentPlacement === null) {
      break;
    }

    winners.push({
      playerId: leaderboardEntry.playerId,
      placement: currentPlacement,
      goals: leaderboardEntry.goals,
    });
  }

  return winners;
}

export interface ProcessHourLeaderboardRewardsResult {
  hourKey: string;
  rewardedPlayersCount: number;
  // False when the ranking is not in Redis: it expired or nobody scored in the hour.
  hasRanking: boolean;
}

export async function processHourLeaderboardRewards(
  hourKey: string
): Promise<ProcessHourLeaderboardRewardsResult> {
  const leaderboardKey = buildHourlyLeaderboardKey(hourKey);
  const rawEntries = await redisClient.zrevrange(leaderboardKey, 0, -1, "WITHSCORES");
  const leaderboardEntries = buildLeaderboardEntriesFromZset(rawEntries);
  const winners = resolveHourLeaderboardWinners(leaderboardEntries);

  if (winners.length === 0) {
    return {
      hourKey,
      rewardedPlayersCount: 0,
      hasRanking: false,
    };
  }

  const vipExpiry = getPlayerPrizeVipExpiry(new Date());
  const rewardedPlayers = await db.transaction(async (transaction) => {
    const isPayoutCreated = await tryCreateRewardPayout({
      db: transaction,
      type: "hour",
      periodKey: hourKey,
    });

    if (!isPayoutCreated) {
      console.log(`[leaderboard_reward] already paid hourKey=${hourKey}`);
      return [];
    }

    const rewardVipItemByPlacement = new Map<number, string>();

    for (const [placementKey, reward] of Object.entries(HOUR_LEADERBOARD_REWARDS)) {
      const placement = Number(placementKey);
      const vipItem = await getStoreItemByTypeAndDurationSeconds({
        db: transaction,
        itemType: "vip",
        durationSeconds: reward.vipDurationSeconds,
      });

      if (!vipItem) {
        throw new Error(`VIP reward item not found for placement ${placement}.`);
      }

      rewardVipItemByPlacement.set(placement, vipItem.id);
    }

    const paidWinners: HourLeaderboardWinner[] = [];

    for (const winner of winners) {
      const reward = HOUR_LEADERBOARD_REWARDS[winner.placement];
      const vipItemId = rewardVipItemByPlacement.get(winner.placement);

      if (!vipItemId) {
        throw new Error(`VIP reward item not found for placement ${winner.placement}.`);
      }

      const updatedPlayerCoins = await incrementPlayerCoins({
        db: transaction,
        playerId: winner.playerId,
        amount: reward.coinReward,
      });

      // The player was deleted. The others keep their placement and are still paid.
      if (!updatedPlayerCoins) {
        console.warn(
          `[leaderboard_reward] skipped deleted player hourKey=${hourKey} playerId=${winner.playerId} placement=${winner.placement}`
        );
        continue;
      }

      await upsertPlayerItemQuantityIncrease({
        db: transaction,
        playerId: winner.playerId,
        itemId: vipItemId,
        quantityToIncrease: reward.vipQuantity,
        expiry: vipExpiry,
      });

      paidWinners.push(winner);
    }

    return paidWinners.map((winner) => {
      const reward = HOUR_LEADERBOARD_REWARDS[winner.placement];
      const vipItemId = rewardVipItemByPlacement.get(winner.placement)!;

      return {
        ...winner,
        vipItemId,
        vipDurationSeconds: reward.vipDurationSeconds,
        vipQuantity: reward.vipQuantity,
        coinReward: reward.coinReward,
      };
    });
  });

  await createAndDeliverNotificationsBestEffort(
    rewardedPlayers.flatMap((rewardedPlayer) => [
      {
        playerId: rewardedPlayer.playerId,
        type: "vip_received",
        payload: {
          itemId: rewardedPlayer.vipItemId,
          quantity: rewardedPlayer.vipQuantity,
          lots: [toItemLot({ ...vipExpiry, quantity: rewardedPlayer.vipQuantity })],
          reason: HOUR_LEADERBOARD_REWARD_REASON,
          hourKey,
          placement: rewardedPlayer.placement,
          goals: rewardedPlayer.goals,
        },
      },
      {
        playerId: rewardedPlayer.playerId,
        type: "system",
        payload: {
          message: "Hourly leaderboard reward received.",
          reason: HOUR_LEADERBOARD_REWARD_REASON,
          hourKey,
          placement: rewardedPlayer.placement,
          goals: rewardedPlayer.goals,
          coinReward: rewardedPlayer.coinReward,
          vipDurationSeconds: rewardedPlayer.vipDurationSeconds,
        },
      },
    ])
  );

  await evaluateRankAchievements({ ruleType: "hour_rank", rankedPlayers: rewardedPlayers });

  console.log(
    `[leaderboard_reward] processed hourKey=${hourKey} rewardedPlayersCount=${rewardedPlayers.length}`
  );

  return {
    hourKey,
    rewardedPlayersCount: rewardedPlayers.length,
    hasRanking: true,
  };
}
