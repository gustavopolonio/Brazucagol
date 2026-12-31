import type { GameRules, PlacementPrize } from "@/lib/game-rules-api";

const HOUR_SECONDS = 60 * 60;
const DAY_SECONDS = 24 * HOUR_SECONDS;

/** `[coins, vipQuantity, vipHours]` of each placement, from the first one. */
function toPlacementPrizes(prizes: [number, number, number][]): PlacementPrize[] {
  return prizes.map(([coins, vipQuantity, vipHours], index) => ({
    coins,
    placement: index + 1,
    vipDurationSeconds: vipHours * HOUR_SECONDS,
    vipQuantity,
  }));
}

/** Only for the app without a backend, so nothing here has to follow the values of the server. */
export const mockGameRules: GameRules = {
  actions: {
    cooldownSeconds: { standard: 600, vip: 300 },
    goalCoins: { free_kick: 15, penalty: 10, trail: 25 },
  },
  cupSquads: { emptySquadAddsClubGoals: false, maxPlayers: 11 },
  currentSeason: {
    cups: [
      {
        id: "copa-brazuca",
        name: "Copa Brazuca",
        prizes: toPlacementPrizes([[150_000, 50, 24], [90_000, 35, 24], [60_000, 25, 24]]),
        usesSquads: true,
      },
      {
        id: "copa-do-brasil",
        name: "Copa do Brasil",
        prizes: toPlacementPrizes([[120_000, 35, 24], [90_000, 25, 24], [60_000, 20, 24]]),
        usesSquads: false,
      },
      { id: "copa-relampago", name: "Copa Relâmpago", prizes: toPlacementPrizes([[30_000, 0, 24]]), usesSquads: false },
      { id: "copa-da-amizade", name: "Copa da Amizade", prizes: [], usesSquads: true },
    ],
    id: "season",
    name: "2026/2027",
  },
  league: {
    clubsMovedPerBoundary: 4,
    clubsPerDivision: 20,
    divisions: [
      {
        name: "Série A",
        number: 1,
        prizes: toPlacementPrizes([[120_000, 35, 24], [90_000, 25, 24], [60_000, 20, 24], [40_000, 15, 24]]),
      },
      {
        name: "Série B",
        number: 2,
        prizes: toPlacementPrizes([[70_000, 15, 24], [50_000, 12, 24], [35_000, 10, 24], [25_000, 8, 24]]),
      },
      {
        name: "Série C",
        number: 3,
        prizes: toPlacementPrizes([[40_000, 10, 24], [28_000, 7, 24], [20_000, 5, 24], [15_000, 3, 24]]),
      },
      {
        name: "Série D",
        number: 4,
        prizes: toPlacementPrizes([[20_000, 5, 24], [14_000, 4, 24], [10_000, 3, 24], [7_000, 2, 24]]),
      },
    ],
    drawBonus: { coins: 500, vipDurationSeconds: 3 * HOUR_SECONDS, vipQuantity: 1 },
    winBonus: { coins: 1_000, vipDurationSeconds: 6 * HOUR_SECONDS, vipQuantity: 1 },
  },
  rankings: {
    hour: toPlacementPrizes([[150, 1, 1], [90, 1, 0.5], [60, 1, 0.25]]),
    round: toPlacementPrizes([
      [2_500, 1, 24], [1_700, 1, 12], [1_200, 1, 8], [1_000, 1, 4], [800, 1, 4],
      [600, 1, 4], [500, 1, 4], [400, 1, 4], [300, 1, 4], [200, 1, 4],
    ]),
    season: toPlacementPrizes([
      [40_000, 3, 24], [30_000, 2, 24], [22_000, 1, 24], [16_000, 1, 12], [13_000, 1, 12],
      [10_000, 1, 12], [8_000, 1, 12], [6_500, 1, 12], [5_500, 1, 12], [4_500, 1, 12],
    ]),
  },
  rounds: { durationSeconds: DAY_SECONDS, startHour: 19 },
  seasonRecords: [
    { coins: 10_000, type: "hour_goals", vipDurationSeconds: DAY_SECONDS, vipQuantity: 1 },
    { coins: 20_000, type: "round_goals", vipDurationSeconds: DAY_SECONDS, vipQuantity: 2 },
  ],
  transfers: { initialPassQuantity: 1, proposalLifetimeSeconds: 3 * DAY_SECONDS },
  vip: {
    durationsSeconds: [0.25, 0.5, 1, 3, 4, 6, 8, 12, 24, 3 * 24, 7 * 24, 15 * 24].map((hours) => hours * HOUR_SECONDS),
    expiry: {
      clubPrizes: { expiryType: "end_of_next_season", lifetimeSeconds: null },
      playerPrizes: { expiryType: "fixed_date", lifetimeSeconds: 30 * DAY_SECONDS },
      purchases: { expiryType: "never", lifetimeSeconds: null },
    },
    maxActiveSeconds: 21 * DAY_SECONDS,
  },
};
