import { type SeasonRecordType } from "@/db/schema";

// The prizes paid to players: the ones of the rankings and of the season records. The rewards services
// pay them, and GET /game-rules shows them (services/gameRules.ts).
// Each VIP duration used here needs a VIP item in seed-store-items.ts.

export interface PlayerPrize {
  vipDurationSeconds: number;
  vipQuantity: number;
  coinReward: number;
}

// Placement -> prize, from 1 and without gaps: the last one is the last placement that is paid.
export type PlayerPrizeByPlacement = Record<number, PlayerPrize>;

export const HOUR_LEADERBOARD_REWARDS: PlayerPrizeByPlacement = {
  1: { vipDurationSeconds: 60 * 60, vipQuantity: 1, coinReward: 150 },
  2: { vipDurationSeconds: 30 * 60, vipQuantity: 1, coinReward: 90 },
  3: { vipDurationSeconds: 15 * 60, vipQuantity: 1, coinReward: 60 },
};

export const ROUND_LEADERBOARD_REWARDS: PlayerPrizeByPlacement = {
  1: { vipDurationSeconds: 24 * 60 * 60, vipQuantity: 1, coinReward: 2500 },
  2: { vipDurationSeconds: 12 * 60 * 60, vipQuantity: 1, coinReward: 1700 },
  3: { vipDurationSeconds: 8 * 60 * 60, vipQuantity: 1, coinReward: 1200 },
  4: { vipDurationSeconds: 4 * 60 * 60, vipQuantity: 1, coinReward: 1000 },
  5: { vipDurationSeconds: 4 * 60 * 60, vipQuantity: 1, coinReward: 800 },
  6: { vipDurationSeconds: 4 * 60 * 60, vipQuantity: 1, coinReward: 600 },
  7: { vipDurationSeconds: 4 * 60 * 60, vipQuantity: 1, coinReward: 500 },
  8: { vipDurationSeconds: 4 * 60 * 60, vipQuantity: 1, coinReward: 400 },
  9: { vipDurationSeconds: 4 * 60 * 60, vipQuantity: 1, coinReward: 300 },
  10: { vipDurationSeconds: 4 * 60 * 60, vipQuantity: 1, coinReward: 200 },
};

export const SEASON_LEADERBOARD_REWARDS: PlayerPrizeByPlacement = {
  1: { vipDurationSeconds: 24 * 60 * 60, vipQuantity: 3, coinReward: 40000 },
  2: { vipDurationSeconds: 24 * 60 * 60, vipQuantity: 2, coinReward: 30000 },
  3: { vipDurationSeconds: 24 * 60 * 60, vipQuantity: 1, coinReward: 22000 },
  4: { vipDurationSeconds: 12 * 60 * 60, vipQuantity: 1, coinReward: 16000 },
  5: { vipDurationSeconds: 12 * 60 * 60, vipQuantity: 1, coinReward: 13000 },
  6: { vipDurationSeconds: 12 * 60 * 60, vipQuantity: 1, coinReward: 10000 },
  7: { vipDurationSeconds: 12 * 60 * 60, vipQuantity: 1, coinReward: 8000 },
  8: { vipDurationSeconds: 12 * 60 * 60, vipQuantity: 1, coinReward: 6500 },
  9: { vipDurationSeconds: 12 * 60 * 60, vipQuantity: 1, coinReward: 5500 },
  10: { vipDurationSeconds: 12 * 60 * 60, vipQuantity: 1, coinReward: 4500 },
};

export const SEASON_RECORD_REWARD_BY_TYPE: Record<SeasonRecordType, PlayerPrize> = {
  hour_goals: { vipDurationSeconds: 24 * 60 * 60, vipQuantity: 1, coinReward: 10000 },
  round_goals: { vipDurationSeconds: 24 * 60 * 60, vipQuantity: 2, coinReward: 20000 },
};
