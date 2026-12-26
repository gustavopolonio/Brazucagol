import { COPA_BRAZUCA_NAME, COPA_DO_BRASIL_NAME } from "@/services/cup";

// Every prize paid to clubs. Coins go to the club coins and VIPs to the club inventory, from where
// the president and the vice-president give them to players.
// Each VIP duration used here needs a VIP item in seed-store-items.ts.

const HOUR_IN_SECONDS = 60 * 60;

export interface ClubPrize {
  coins: number;
  vipQuantity: number;
  vipDurationSeconds: number;
}

type ClubPrizeByPlacement = Record<number, Omit<ClubPrize, "vipDurationSeconds">>;

export const PLACEMENT_PRIZE_VIP_DURATION_SECONDS = 24 * HOUR_IN_SECONDS;

// Division number -> final placement -> prize
export const LEAGUE_PRIZES: Record<number, ClubPrizeByPlacement> = {
  // Série A
  1: {
    1: { vipQuantity: 35, coins: 120000 },
    2: { vipQuantity: 25, coins: 90000 },
    3: { vipQuantity: 20, coins: 60000 },
    4: { vipQuantity: 15, coins: 40000 },
  },
  // Série B
  2: {
    1: { vipQuantity: 15, coins: 70000 },
    2: { vipQuantity: 12, coins: 50000 },
    3: { vipQuantity: 10, coins: 35000 },
    4: { vipQuantity: 8, coins: 25000 },
  },
  // Série C
  3: {
    1: { vipQuantity: 10, coins: 40000 },
    2: { vipQuantity: 7, coins: 28000 },
    3: { vipQuantity: 5, coins: 20000 },
    4: { vipQuantity: 3, coins: 15000 },
  },
  // Série D
  4: {
    1: { vipQuantity: 5, coins: 20000 },
    2: { vipQuantity: 4, coins: 14000 },
    3: { vipQuantity: 3, coins: 10000 },
    4: { vipQuantity: 2, coins: 7000 },
  },
};

// Cup name -> placement (1 = champion, 2 = finalist) -> prize. Cups not listed here pay no prize.
// TODO: 3rd place is not paid yet. The cups have no third-place match, so there is no rule to
// decide who finished 3rd.
export const CUP_PRIZES: Record<string, ClubPrizeByPlacement> = {
  [COPA_DO_BRASIL_NAME]: {
    1: { vipQuantity: 35, coins: 120000 },
    2: { vipQuantity: 25, coins: 90000 },
    3: { vipQuantity: 20, coins: 60000 },
  },
  [COPA_BRAZUCA_NAME]: {
    1: { vipQuantity: 50, coins: 150000 },
    2: { vipQuantity: 35, coins: 90000 },
    3: { vipQuantity: 25, coins: 60000 },
  },
};

// Paid when a league match finishes. The loser gets nothing.
export const LEAGUE_MATCH_WIN_BONUS: ClubPrize = {
  coins: 1000,
  vipQuantity: 1,
  vipDurationSeconds: 6 * HOUR_IN_SECONDS,
};

// Paid to each club: half of the win bonus
export const LEAGUE_MATCH_DRAW_BONUS: ClubPrize = {
  coins: 500,
  vipQuantity: 1,
  vipDurationSeconds: 3 * HOUR_IN_SECONDS,
};
