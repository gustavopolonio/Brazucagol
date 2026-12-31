// The payouts pay what GET /game-rules shows: every test reads the endpoint first and compares it with what is
// really received. The amounts themselves are in leaderboardRewards.test.ts and clubPrizesService.test.ts.
import { useIntegrationServices } from "@/integrationTests/services";
import assert from "node:assert/strict";
import { after, before, beforeEach, test, type TestContext } from "node:test";
import Fastify, { type FastifyInstance } from "fastify";
import { LEAGUE_PRIZES } from "@/config/clubPrizes";
import { HOUR_LEADERBOARD_REWARDS } from "@/config/playerPrizes";
import { leagueDivisions, leagueStandings, users } from "@/db/schema";
import {
  createClub,
  createCup,
  createCupMatch,
  createLeague,
  createPlayer,
  createSeason,
  createSessionCookie,
  getVipItemId,
  readClubCoins,
  readClubItemQuantity,
  readClubLotExpiries,
  readPlayer,
  readPlayerItemQuantity,
  readPlayerLotExpiries,
} from "@/integrationTests/fixtures";
import { db } from "@/lib/drizzle";
import { redisClient } from "@/lib/redis";
import { adminRoutes } from "@/plugins/adminRoutes";
import { errorHandler } from "@/plugins/errorHandler";
import { listFinishedCups } from "@/repositories/cupRepository";
import { gameRulesRoutes } from "@/routes/gameRules";
import { processCupPrizes, processLeaguePrizes } from "@/services/clubPrizesService";
import { type getGameRules } from "@/services/gameRules";
import { processHourLeaderboardRewards } from "@/services/hourLeaderboardRewardsService";
import { toItemLot } from "@/services/itemLots";
import { processRoundLeaderboardRewards } from "@/services/roundLeaderboardRewardsService";
import { processSeasonLeaderboardRewards } from "@/services/seasonLeaderboardRewardsService";
import { changeValue } from "@/testSupport/changeValue";

type GameRules = Awaited<ReturnType<typeof getGameRules>>;
type PlacementPrize = GameRules["rankings"]["hour"][number];

const NOW = new Date("2026-03-10T15:30:00.000Z");
const HOUR_KEY = "2026031011";
const ROUND_ID = "66666666-6666-4666-8666-666666666666:3";

let fastify: FastifyInstance;
let seasonId: string;

useIntegrationServices({ now: NOW });

before(async () => {
  fastify = Fastify();
  fastify.setErrorHandler(errorHandler);
  fastify.register(gameRulesRoutes);
  fastify.register(adminRoutes);
  await fastify.ready();
});

after(() => fastify.close());

beforeEach(async () => {
  seasonId = await createSeason({
    startsAt: new Date("2026-02-01T22:00:00.000Z"),
    endsAt: new Date("2026-03-20T22:00:00.000Z"),
  });
});

async function getRules(): Promise<GameRules> {
  const response = await fastify.inject({ method: "GET", url: "/game-rules" });
  assert.equal(response.statusCode, 200, response.body);

  return response.json();
}

// One player more than the prizes, best first. Returns what each one received.
async function payRanking(
  leaderboardKey: string,
  prizes: PlacementPrize[],
  pay: () => Promise<unknown>
) {
  const players = await Promise.all(
    Array.from({ length: prizes.length + 1 }, () => createPlayer())
  );
  await redisClient.zadd(
    leaderboardKey,
    ...players.flatMap(({ playerId }, index) => [100 - index, playerId])
  );
  await pay();

  return players.map(({ playerId }) => playerId);
}

async function assertPlayersReceived(playerIds: string[], prizes: PlacementPrize[]) {
  const [unpaidPlayerId] = playerIds.slice(prizes.length);
  assert.equal((await readPlayer(unpaidPlayerId)).coins, 0);

  for (const [index, prize] of prizes.entries()) {
    const vipItemId = await getVipItemId(prize.vipDurationSeconds);
    assert.deepEqual(
      [
        (await readPlayer(playerIds[index])).coins,
        await readPlayerItemQuantity(playerIds[index], vipItemId),
      ],
      [prize.coins, prize.vipQuantity],
      `placement ${prize.placement}`
    );
  }
}

async function assertClubsReceived(clubIds: string[], prizes: PlacementPrize[]) {
  for (const [index, prize] of prizes.entries()) {
    const vipItemId = await getVipItemId(prize.vipDurationSeconds);
    assert.deepEqual(
      [await readClubCoins(clubIds[index]), await readClubItemQuantity(clubIds[index], vipItemId)],
      [prize.coins, prize.vipQuantity],
      `placement ${prize.placement}`
    );
  }
}

test("the rankings pay the prizes that are shown", async () => {
  const { rankings } = await getRules();
  const hourPlayerIds = await payRanking(`leaderboard:v1:hour:${HOUR_KEY}`, rankings.hour, () =>
    processHourLeaderboardRewards(HOUR_KEY)
  );
  const roundPlayerIds = await payRanking(`leaderboard:v1:round:${ROUND_ID}`, rankings.round, () =>
    processRoundLeaderboardRewards({ roundId: ROUND_ID })
  );
  const seasonPlayerIds = await payRanking(
    `leaderboard:v1:season:${seasonId}`,
    rankings.season,
    () => processSeasonLeaderboardRewards(seasonId)
  );

  await assertPlayersReceived(hourPlayerIds, rankings.hour);
  await assertPlayersReceived(roundPlayerIds, rankings.round);
  await assertPlayersReceived(seasonPlayerIds, rankings.season);
});

test("a prize changed in the config changes what is shown and what is paid", async (context: TestContext) => {
  changeValue(context, HOUR_LEADERBOARD_REWARDS[2], "coinReward", 777);
  changeValue(context, HOUR_LEADERBOARD_REWARDS[2], "vipQuantity", 4);
  changeValue(context, LEAGUE_PRIZES[1][1], "coins", 888);

  const { rankings, league } = await getRules();
  assert.deepEqual([rankings.hour[1].coins, rankings.hour[1].vipQuantity], [777, 4]);
  assert.equal(league.divisions[0].prizes[0].coins, 888);

  const playerIds = await payRanking(`leaderboard:v1:hour:${HOUR_KEY}`, rankings.hour, () =>
    processHourLeaderboardRewards(HOUR_KEY)
  );
  const championId = await createClub("Champion");
  await createLeague({ seasonId, clubIds: [championId] });
  await processLeaguePrizes(seasonId);

  await assertPlayersReceived(playerIds, rankings.hour);
  await assertClubsReceived([championId], league.divisions[0].prizes.slice(0, 1));
});

test("the league pays the prizes that are shown in each division", async () => {
  const { league } = await getRules();
  const { competitionId } = await createLeague({ seasonId, clubIds: [await createClub("Other")] });
  await db.delete(leagueStandings);
  await db.delete(leagueDivisions);
  const clubIdsByDivision: string[][] = [];

  for (const { number, name, prizes } of league.divisions) {
    const [division] = await db
      .insert(leagueDivisions)
      .values({ competitionId, divisionNumber: number, name })
      .returning({ id: leagueDivisions.id });
    const clubIds = await Promise.all(
      Array.from({ length: prizes.length + 1 }, (_, index) => createClub(`${name} ${index}`))
    );
    await db.insert(leagueStandings).values(
      clubIds.map((clubId, index) => ({
        competitionId,
        divisionId: division.id,
        clubId,
        points: 100 - index,
      }))
    );
    clubIdsByDivision.push(clubIds);
  }

  await processLeaguePrizes(seasonId);

  for (const [index, { prizes }] of league.divisions.entries()) {
    const clubIds = clubIdsByDivision[index];
    await assertClubsReceived(clubIds, prizes);
    assert.equal(await readClubCoins(clubIds.at(-1)), 0);
  }
});

test("a cup edited by the admin shows its new rules at once, and pays them", async () => {
  const [{ adminUserId }] = await db
    .insert(users)
    .values({ name: "Admin", email: "admin@throwaway.test", role: "admin" })
    .returning({ adminUserId: users.id });
  const cookie = await createSessionCookie(adminUserId);
  const cupId = await createCup({
    seasonId,
    name: "Copa Nova",
    cupRules: { prizes: [{ coins: 10, vipQuantity: 1 }], usesSquads: false },
  });
  const [{ usesSquads: usedSquads, prizes: oldPrizes }] = (await getRules()).currentSeason.cups;
  assert.equal(usedSquads, false);
  assert.deepEqual(
    oldPrizes.map(({ coins }) => coins),
    [10]
  );

  const response = await fastify.inject({
    method: "PATCH",
    url: `/admin/seasons/${seasonId}/cups/${cupId}`,
    payload: {
      confirm: true,
      usesSquads: true,
      prizes: [
        { coins: 3000, vipQuantity: 7 },
        { coins: 2000, vipQuantity: 0 },
      ],
    },
    headers: { cookie },
  });
  assert.equal(response.statusCode, 200, response.body);

  const [cup] = (await getRules()).currentSeason.cups;
  assert.equal(cup.usesSquads, true);
  assert.deepEqual(
    cup.prizes.map(({ placement, coins, vipQuantity }) => [placement, coins, vipQuantity]),
    [
      [1, 3000, 7],
      [2, 2000, 0],
    ]
  );

  const [championId, finalistId] = [await createClub("Champion"), await createClub("Finalist")];
  await createCupMatch({
    roundSlug: "final",
    competitionId: cupId,
    status: "finished",
    date: new Date("2026-03-08T22:00:00.000Z"),
    clubHomeId: championId,
    clubAwayId: finalistId,
    winnerClubId: championId,
  });
  const [finishedCup] = await listFinishedCups({ db });
  await processCupPrizes(finishedCup);

  await assertClubsReceived([championId, finalistId], cup.prizes);
});

test("the VIPs that are paid expire as it is shown", async () => {
  const { rankings, vip } = await getRules();
  const [playerId] = await payRanking(`leaderboard:v1:hour:${HOUR_KEY}`, rankings.hour, () =>
    processHourLeaderboardRewards(HOUR_KEY)
  );
  const championId = await createClub("Champion");
  await createLeague({ seasonId, clubIds: [championId] });
  await processLeaguePrizes(seasonId);

  const [playerExpiry] = await readPlayerLotExpiries(playerId);
  const [clubExpiry] = await readClubLotExpiries(championId);

  assert.equal(
    toItemLot({ quantity: 1, ...playerExpiry }).expiryType,
    vip.expiry.playerPrizes.expiryType
  );
  assert.equal(
    playerExpiry.expiresAt.getTime() - NOW.getTime(),
    vip.expiry.playerPrizes.lifetimeSeconds * 1000
  );
  assert.equal(
    toItemLot({ quantity: 1, ...clubExpiry }).expiryType,
    vip.expiry.clubPrizes.expiryType
  );
});
