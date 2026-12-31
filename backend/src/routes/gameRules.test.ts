// What GET /game-rules answers. That the payouts use the same values is in gameRules.integration.ts.
import assert from "node:assert/strict";
import { after, before, beforeEach, mock, test } from "node:test";
import Fastify, { type FastifyInstance } from "fastify";
import type { StoredCupRules } from "@/config/cupRules";
import { changeValue } from "@/testSupport/changeValue";
import { createModuleMocker } from "@/testSupport/mockModule";

const mockModule = createModuleMocker(import.meta.url);
const HOUR_IN_SECONDS = 60 * 60;
const DAY_IN_SECONDS = 24 * HOUR_IN_SECONDS;
const SEASON = { id: "season", name: "2025/2026", startsAt: new Date(), endsAt: new Date() };

interface FakeCompetition {
  id: string;
  type: "league" | "cup";
  name: string;
  cupRules: StoredCupRules | null;
}

const env = {
  COOLDOWN_STANDARD_SECONDS: 600,
  COOLDOWN_VIP_SECONDS: 300,
  GOAL_PROBABILITY_PENALTY: 0.8123,
  BETTER_AUTH_SECRET: "the-secret",
};
let fastify: FastifyInstance;
let currentSeason: typeof SEASON | null;
let competitions: FakeCompetition[];
let isDatabaseFailing: boolean;

before(async () => {
  mockModule("../env/index.ts", { env });
  mockModule("../lib/drizzle.ts", { db: {} });
  mockModule("../repositories/seasonRepository.ts", {
    getCurrentSeason: async () => {
      if (isDatabaseFailing) {
        throw new Error("select secret_column from seasons");
      }

      return currentSeason;
    },
    getSeasonById: async () => null, // Imported by the league service, never called here
    getSeasonCompetitionsBySeasonId: async ({ seasonId }: { seasonId: string }) =>
      seasonId === SEASON.id ? competitions : [],
  });
  mockModule("../repositories/storeItemsRepository.ts", {
    listStoreItemTypesAndDurations: async () => [
      { type: "vip", durationSeconds: DAY_IN_SECONDS },
      { type: "transfer_pass", durationSeconds: null },
      { type: "vip", durationSeconds: HOUR_IN_SECONDS },
      { type: "vip", durationSeconds: DAY_IN_SECONDS },
    ],
  });

  const { gameRulesRoutes } = await import("@/routes/gameRules");
  const { errorHandler } = await import("@/plugins/errorHandler");

  fastify = Fastify();
  fastify.setErrorHandler(errorHandler);
  fastify.register(gameRulesRoutes);
  await fastify.ready();
});

after(() => fastify.close());

beforeEach(() => {
  currentSeason = SEASON;
  competitions = [];
  isDatabaseFailing = false;
});

async function getGameRules() {
  const response = await fastify.inject({ method: "GET", url: "/game-rules" });
  assert.equal(response.statusCode, 200, response.body);

  return response.json();
}

test("answers anyone, with a cache of one minute", async () => {
  const response = await fastify.inject({ method: "GET", url: "/game-rules" });

  assert.equal(response.statusCode, 200);
  assert.equal(response.headers["cache-control"], "public, max-age=60");
});

test("has the rules of the game", async () => {
  const gameRules = await getGameRules();

  assert.deepEqual(gameRules.actions, {
    cooldownSeconds: { standard: 600, vip: 300 },
    goalCoins: { penalty: 10, free_kick: 15, trail: 25 },
  });
  assert.deepEqual(gameRules.vip, {
    maxActiveSeconds: 21 * DAY_IN_SECONDS,
    durationsSeconds: [HOUR_IN_SECONDS, DAY_IN_SECONDS],
    expiry: {
      playerPrizes: { expiryType: "fixed_date", lifetimeSeconds: 30 * DAY_IN_SECONDS },
      clubPrizes: { expiryType: "end_of_next_season", lifetimeSeconds: null },
      purchases: { expiryType: "never", lifetimeSeconds: null },
    },
  });
  assert.deepEqual(gameRules.transfers, {
    initialPassQuantity: 1,
    proposalLifetimeSeconds: 3 * DAY_IN_SECONDS,
  });
  assert.deepEqual(gameRules.rounds, {
    startHour: 19,
    timeZone: "America/Sao_Paulo",
    durationSeconds: DAY_IN_SECONDS,
  });
  assert.deepEqual(gameRules.cupSquads, { maxPlayers: 11, emptySquadAddsClubGoals: false });
});

test("has the prizes of the players and of the league", async () => {
  const { rankings, seasonRecords, league } = await getGameRules();

  assert.deepEqual(rankings.hour, [
    { placement: 1, coins: 150, vipQuantity: 1, vipDurationSeconds: HOUR_IN_SECONDS },
    { placement: 2, coins: 90, vipQuantity: 1, vipDurationSeconds: HOUR_IN_SECONDS / 2 },
    { placement: 3, coins: 60, vipQuantity: 1, vipDurationSeconds: HOUR_IN_SECONDS / 4 },
  ]);
  assert.equal(rankings.round.length, 10);
  assert.equal(rankings.season.length, 10);
  assert.deepEqual(
    rankings.season.map(({ placement }: { placement: number }) => placement),
    [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
  );
  assert.deepEqual(seasonRecords, [
    { type: "hour_goals", coins: 10000, vipQuantity: 1, vipDurationSeconds: DAY_IN_SECONDS },
    { type: "round_goals", coins: 20000, vipQuantity: 2, vipDurationSeconds: DAY_IN_SECONDS },
  ]);
  assert.equal(league.clubsPerDivision, 20);
  assert.equal(league.clubsMovedPerBoundary, 4);
  assert.deepEqual(
    league.divisions.map(({ number, name }: { number: number; name: string }) => [number, name]),
    [
      [1, "Série A"],
      [2, "Série B"],
      [3, "Série C"],
      [4, "Série D"],
    ]
  );
  assert.deepEqual(league.divisions[3].prizes[1], {
    placement: 2,
    coins: 14000,
    vipQuantity: 4,
    vipDurationSeconds: DAY_IN_SECONDS,
  });
  assert.deepEqual(league.winBonus, {
    coins: 1000,
    vipQuantity: 1,
    vipDurationSeconds: 6 * HOUR_IN_SECONDS,
  });
  assert.deepEqual(league.drawBonus, {
    coins: 500,
    vipQuantity: 1,
    vipDurationSeconds: 3 * HOUR_IN_SECONDS,
  });
});

test("a changed constant changes the answer", async (context) => {
  const playerPrizes = await import("@/config/playerPrizes");
  const clubPrizes = await import("@/config/clubPrizes");
  const goals = await import("@/config/goals");
  changeValue(context, playerPrizes.HOUR_LEADERBOARD_REWARDS[1], "coinReward", 777);
  changeValue(context, playerPrizes.ROUND_LEADERBOARD_REWARDS[10], "vipQuantity", 6);
  changeValue(context, playerPrizes.SEASON_RECORD_REWARD_BY_TYPE.hour_goals, "coinReward", 1);
  changeValue(context, clubPrizes.LEAGUE_PRIZES[1][1], "coins", 999);
  changeValue(context, clubPrizes.LEAGUE_MATCH_WIN_BONUS, "coins", 1234);
  changeValue(context, goals.COIN_REWARD_BY_ACTION, "trail", 40);
  changeValue(context, env, "COOLDOWN_VIP_SECONDS", 120);

  const { actions, rankings, seasonRecords, league } = await getGameRules();

  assert.equal(rankings.hour[0].coins, 777);
  assert.equal(rankings.round[9].vipQuantity, 6);
  assert.equal(seasonRecords[0].coins, 1);
  assert.equal(league.divisions[0].prizes[0].coins, 999);
  assert.equal(league.winBonus.coins, 1234);
  assert.equal(actions.goalCoins.trail, 40);
  assert.equal(actions.cooldownSeconds.vip, 120);
});

test("each cup has its stored rules, whatever its name, and an old one has the rules of its name", async () => {
  competitions = [
    { id: "league", type: "league", name: "Liga", cupRules: null },
    { id: "old", type: "cup", name: "Copa Brazuca", cupRules: null },
    {
      id: "edited",
      type: "cup",
      name: "Copa do Brasil",
      cupRules: { prizes: [{ coins: 5, vipQuantity: 0 }], usesSquads: true },
    },
    { id: "custom", type: "cup", name: "Copa Nova", cupRules: { prizes: [], usesSquads: false } },
  ];

  const { currentSeason: season } = await getGameRules();

  assert.deepEqual([season.id, season.name], ["season", "2025/2026"]);
  assert.deepEqual(season.cups, [
    {
      id: "old",
      name: "Copa Brazuca",
      usesSquads: true,
      prizes: [
        { placement: 1, coins: 150000, vipQuantity: 50, vipDurationSeconds: DAY_IN_SECONDS },
        { placement: 2, coins: 90000, vipQuantity: 35, vipDurationSeconds: DAY_IN_SECONDS },
        { placement: 3, coins: 60000, vipQuantity: 25, vipDurationSeconds: DAY_IN_SECONDS },
      ],
    },
    {
      id: "edited",
      name: "Copa do Brasil",
      usesSquads: true,
      prizes: [{ placement: 1, coins: 5, vipQuantity: 0, vipDurationSeconds: DAY_IN_SECONDS }],
    },
    { id: "custom", name: "Copa Nova", usesSquads: false, prizes: [] },
  ]);
});

test("without a season the other rules are still there", async () => {
  currentSeason = null;

  const gameRules = await getGameRules();

  assert.equal(gameRules.currentSeason, null);
  assert.equal(gameRules.rankings.hour.length, 3);
});

test("sends nothing else of the environment", async () => {
  const { body } = await fastify.inject({ method: "GET", url: "/game-rules" });

  assert.doesNotMatch(body, /the-secret|0\.8123|robabilit/);
});

test("a failure has no details and is not cached", async () => {
  mock.method(console, "error", () => {});
  isDatabaseFailing = true;

  const response = await fastify.inject({ method: "GET", url: "/game-rules" });

  assert.equal(response.statusCode, 500);
  assert.equal(response.headers["cache-control"], undefined);
  assert.doesNotMatch(response.body, /secret_column/);
});
