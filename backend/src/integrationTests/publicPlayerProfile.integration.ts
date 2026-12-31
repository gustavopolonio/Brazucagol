import { useIntegrationServices } from "@/integrationTests/services";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { after, before, beforeEach, test } from "node:test";
import { and, eq, isNull } from "drizzle-orm";
import Fastify, { type FastifyInstance } from "fastify";
import {
  clubMembers,
  leagueStandings,
  matches,
  playerNotifications,
  playerRoundStats,
  players,
  users,
} from "@/db/schema";
import {
  createClub,
  createCup,
  createCupMatch,
  createLeague,
  createLeagueMatch,
  createPlayer,
  createSeason,
  getVipItemId,
  givePlayerItem,
  HOUR_IN_SECONDS,
  type TestLeague,
} from "@/integrationTests/fixtures";
import { db } from "@/lib/drizzle";
import { redisClient } from "@/lib/redis";
import { errorHandler } from "@/plugins/errorHandler";
import { publicPlayersRoutes } from "@/routes/players";
import { rankingsRoutes } from "@/routes/rankings";
import { unlockAchievements } from "@/services/achievements";
import { processHourLeaderboardRewards } from "@/services/hourLeaderboardRewardsService";
import { processRoundLeaderboardRewards } from "@/services/roundLeaderboardRewardsService";
import { processSeasonLeaderboardRewards } from "@/services/seasonLeaderboardRewardsService";
import { DEFAULT_AVATAR_CONFIG } from "@/utils/avatarConfig";

const NOW = new Date("2026-03-10T15:30:00.000Z");
const CURRENT_HOUR_KEY = "2026031012"; // 12:30 in Brasília
const FIRST_MATCH_DATE = new Date("2026-03-08T22:00:00.000Z");
const CURRENT_MATCH_DATE = new Date("2026-03-09T22:00:00.000Z");

let fastify: FastifyInstance;
let clubId: string;
let otherClubId: string;
let playerId: string;
let userId: string;

useIntegrationServices({ now: NOW });

before(async () => {
  fastify = Fastify();
  fastify.setErrorHandler(errorHandler);
  fastify.register(publicPlayersRoutes);
  fastify.register(rankingsRoutes);
  await fastify.ready();
});

after(() => fastify.close());

beforeEach(async () => {
  clubId = await createClub("Aurora");
  otherClubId = await createClub("Boreal");
  ({ playerId, userId } = await createPlayer({ clubId, role: "captain" }));
});

async function getProfile(profilePlayerId = playerId) {
  const response = await fastify.inject({
    method: "GET",
    url: `/players/${profilePlayerId}/profile`,
  });

  return { status: response.statusCode, text: response.body, body: response.json() };
}

async function setMembershipDates({ joinedAt, leftAt }: { joinedAt: Date; leftAt?: Date }) {
  await db
    .update(clubMembers)
    .set({ joinedAt, leftAt })
    .where(and(eq(clubMembers.playerId, playerId), isNull(clubMembers.leftAt)));
}

async function createSeasonLeague(): Promise<TestLeague & { seasonId: string }> {
  const seasonId = await createSeason({
    startsAt: FIRST_MATCH_DATE,
    endsAt: new Date("2026-04-09T22:00:00.000Z"),
  });

  return { seasonId, ...(await createLeague({ seasonId, clubIds: [clubId, otherClubId] })) };
}

test("a new player has a profile with zeros and empty lists", async () => {
  const { status, body } = await getProfile();
  const { achievements, name, ...profile } = body;

  assert.equal(status, 200);
  assert.match(name, /^player-/);
  assert.ok(achievements.length > 0);
  assert.ok(achievements.every(({ isUnlocked }: { isUnlocked: boolean }) => !isUnlocked));
  assert.deepEqual(profile, {
    id: playerId,
    isDeleted: false,
    avatar: null,
    level: { id: 1, name: "Level 1", iconUrl: "level-1" },
    club: { id: clubId, name: "Aurora", logoUrl: null, kit: null, role: "captain" },
    stats: {
      rankingPosition: 1,
      totalGoals: 0,
      seasonGoals: null,
      roundGoals: null,
      hourGoals: 0,
      firstMatchAt: null,
      penalty: { goals: 0, attempts: 0 },
      freeKick: { goals: 0, attempts: 0 },
      trail: { goals: 0, attempts: 0 },
    },
    clubTitles: [],
    rankingPlacements: { hour: [], round: [], season: [] },
    seasonPlacements: [],
    transfers: [],
  });
});

test("the profile never has a private field, also when the player has all of them", async () => {
  const mutedBy = await createPlayer();
  await db
    .update(players)
    .set({
      coins: 987654,
      vipExpiresAt: new Date("2031-01-02T03:04:05.000Z"),
      chatMutedUntil: new Date("2032-01-02T03:04:05.000Z"),
      chatMuteReason: "private-mute-reason",
      chatMutedBy: mutedBy.userId,
      avatar: DEFAULT_AVATAR_CONFIG,
    })
    .where(eq(players.id, playerId));
  await db.update(users).set({ name: "Private Person" }).where(eq(users.id, userId));
  const [{ email }] = await db.select().from(users).where(eq(users.id, userId));
  const itemId = await getVipItemId(24 * HOUR_IN_SECONDS);
  await givePlayerItem({ playerId, itemId, quantity: 4321 });
  await db
    .insert(playerNotifications)
    .values({ playerId, type: "system", payload: { message: "private-notification" } });

  const { status, text, body } = await getProfile();

  assert.equal(status, 200);
  assert.deepEqual(Object.keys(body).sort(), [
    "achievements",
    "avatar",
    "club",
    "clubTitles",
    "id",
    "isDeleted",
    "level",
    "name",
    "rankingPlacements",
    "seasonPlacements",
    "stats",
    "transfers",
  ]);
  assert.deepEqual(body.avatar, DEFAULT_AVATAR_CONFIG);

  for (const privateValue of [
    email,
    userId,
    mutedBy.userId,
    itemId,
    "Private Person",
    "987654",
    "4321",
    "2031-01-02",
    "2032-01-02",
    "private-mute-reason",
    "private-notification",
  ]) {
    assert.ok(!text.includes(privateValue), `The profile has the private value ${privateValue}`);
  }

  assert.doesNotMatch(
    text,
    /"(email|userId|coins|items|inventory|vip\w*|isVipActive|chatMute\w*|deletedAt|createdAt|unread\w*|nextClub)"/i
  );
});

test("404 for an unknown player, 400 for what is not an id", async () => {
  assert.deepEqual(await getProfile(crypto.randomUUID()), {
    status: 404,
    text: '{"error":"Player not found."}',
    body: { error: "Player not found." },
  });
  assert.equal((await getProfile("not-an-id")).status, 400);
});

test("a deleted player keeps the history, without the name and the avatar", async () => {
  await db
    .update(players)
    .set({ deletedAt: NOW, avatar: DEFAULT_AVATAR_CONFIG })
    .where(eq(players.id, playerId));

  const { status, body, text } = await getProfile();

  assert.equal(status, 200);
  assert.deepEqual([body.name, body.isDeleted, body.avatar], ["Jogador aposentado", true, null]);
  assert.equal(body.stats.rankingPosition, null);
  assert.ok(!text.includes("player-"));
});

test("the goals and the attempts add the match in progress to the finished ones", async () => {
  const league = await createSeasonLeague();
  const clubs = { clubHomeId: clubId, clubAwayId: otherClubId };
  const finishedMatchId = await createLeagueMatch({
    ...league,
    ...clubs,
    date: FIRST_MATCH_DATE,
    status: "finished",
  });
  const { playerId: scorerId } = await createPlayer({
    clubId,
    totalStats: { autoGoal: 10, penaltyGoal: 3, penaltyAttempts: 5, trailAttempts: 2 },
  });
  await db.insert(playerRoundStats).values({
    playerId: scorerId,
    matchId: finishedMatchId,
    autoGoal: 6,
    penaltyGoal: 1,
    penaltyAttempts: 2,
  });

  // Between two rounds there is no goal of the round, which is not the same as zero
  assert.equal((await getProfile(scorerId)).body.stats.roundGoals, null);

  const currentMatchId = await createLeagueMatch({
    ...league,
    ...clubs,
    date: CURRENT_MATCH_DATE,
    leagueRound: 2,
  });
  await db.insert(playerRoundStats).values({
    playerId: scorerId,
    matchId: currentMatchId,
    autoGoal: 2,
    penaltyGoal: 1,
    penaltyAttempts: 1,
    freeKickAttempts: 4,
    trailGoal: 1,
    trailAttempts: 3,
  });
  await redisClient.zadd(`leaderboard:v1:hour:${CURRENT_HOUR_KEY}`, 3, scorerId);

  assert.deepEqual((await getProfile(scorerId)).body.stats, {
    rankingPosition: 1,
    totalGoals: 17,
    seasonGoals: 11,
    roundGoals: 4,
    hourGoals: 3,
    firstMatchAt: FIRST_MATCH_DATE.toISOString(),
    penalty: { goals: 4, attempts: 6 },
    freeKick: { goals: 0, attempts: 4 },
    trail: { goals: 1, attempts: 5 },
  });
  const otherStats = (await getProfile()).body.stats;
  assert.deepEqual([otherStats.roundGoals, otherStats.firstMatchAt], [0, null]);
});

test("the position is the one of the all-time ranking, without the deleted players", async () => {
  await createPlayer({ totalStats: { autoGoal: 90 }, deletedAt: NOW });

  // Two pairs of players with the same goals, which the ranking orders by name
  for (const autoGoal of [50, 50, 20, 20]) {
    await createPlayer({ totalStats: { autoGoal } });
  }

  const response = await fastify.inject({ method: "GET", url: "/rankings/all-time" });
  const { ranking } = response.json();

  assert.equal(ranking.length, 5);

  for (const { player, position } of ranking) {
    assert.equal((await getProfile(player.id)).body.stats.rankingPosition, position);
  }
});

test("the achievements say which ones the player has", async () => {
  await unlockAchievements({ unlocks: [{ playerId, achievementCode: "joined_club" }] });

  const { achievements } = (await getProfile()).body;
  const unlocked = achievements.filter(({ isUnlocked }: { isUnlocked: boolean }) => isUnlocked);

  assert.deepEqual(
    unlocked.map(({ code }: { code: string }) => code),
    ["joined_club"]
  );
  assert.notEqual(unlocked[0].unlockedAt, null);
});

test("the placements come from the rankings that were paid", async () => {
  const { seasonId, competitionId } = await createSeasonLeague();
  const { playerId: rivalId } = await createPlayer();
  const ranking: [number, string, number, string] = [9, rivalId, 4, playerId];

  for (const hourKey of ["2026031010", "2026031011"]) {
    await redisClient.zadd(`leaderboard:v1:hour:${hourKey}`, ...ranking);
    await processHourLeaderboardRewards(hourKey);
  }

  await redisClient.zadd(`leaderboard:v1:round:${competitionId}:1`, 9, playerId);
  await processRoundLeaderboardRewards({ roundId: `${competitionId}:1` });
  await redisClient.zadd(`leaderboard:v1:season:${seasonId}`, ...ranking);
  await processSeasonLeaderboardRewards(seasonId);

  const { rankingPlacements, seasonPlacements } = (await getProfile()).body;

  assert.deepEqual(rankingPlacements, {
    hour: [{ placement: 2, timesCount: 2 }],
    round: [{ placement: 1, timesCount: 1 }],
    season: [{ placement: 2, timesCount: 1 }],
  });
  assert.deepEqual(seasonPlacements, [{ seasonName: "Season", placement: 2 }]);
});

test("a title counts for who was in the club when the last match started", async () => {
  const league = await createSeasonLeague();
  const clubs = { clubHomeId: clubId, clubAwayId: otherClubId };
  await db.update(leagueStandings).set({ points: 9 }).where(eq(leagueStandings.clubId, clubId));
  await createLeagueMatch({ ...league, ...clubs, date: FIRST_MATCH_DATE, status: "finished" });
  const lastMatchId = await createLeagueMatch({
    ...league,
    ...clubs,
    date: CURRENT_MATCH_DATE,
    leagueRound: 2,
  });

  for (const name of ["Copa do Brasil", "Copa Brazuca"]) {
    const cupId = await createCup({ seasonId: league.seasonId, name });
    await createCupMatch({
      ...clubs,
      competitionId: cupId,
      roundSlug: "final",
      status: "finished",
      date: CURRENT_MATCH_DATE,
      winnerClubId: name === "Copa do Brasil" ? clubId : otherClubId,
    });
    await createCupMatch({
      ...clubs,
      competitionId: cupId,
      roundSlug: "final",
      isThirdPlace: true,
      status: "finished",
      date: CURRENT_MATCH_DATE,
      winnerClubId: clubId,
    });
  }

  const cupTitle = {
    competitionType: "cup",
    competitionName: "Copa do Brasil",
    titlesCount: 1,
  };
  const leagueTitle = { competitionType: "league", competitionName: "League", titlesCount: 1 };
  await setMembershipDates({ joinedAt: FIRST_MATCH_DATE });

  // The leader of a league that did not end is not the champion
  assert.deepEqual((await getProfile()).body.clubTitles, [cupTitle]);

  await db.update(matches).set({ status: "finished" }).where(eq(matches.id, lastMatchId));
  assert.deepEqual((await getProfile()).body.clubTitles, [leagueTitle, cupTitle]);

  // Arrived after the last match started
  await setMembershipDates({ joinedAt: NOW });
  assert.deepEqual((await getProfile()).body.clubTitles, []);

  // Left before it
  await setMembershipDates({ joinedAt: FIRST_MATCH_DATE, leftAt: FIRST_MATCH_DATE });
  await db
    .insert(clubMembers)
    .values({ playerId, clubId: otherClubId, joinedAt: FIRST_MATCH_DATE });
  assert.deepEqual((await getProfile()).body.clubTitles, [
    { ...cupTitle, competitionName: "Copa Brazuca" },
  ]);
});

test("the transfers are only the ones of the player", async () => {
  const { playerId: otherPlayerId } = await createPlayer({ clubId });
  const transferredAt = new Date("2026-03-01T10:00:00.000Z");

  for (const transferredPlayerId of [playerId, otherPlayerId]) {
    await db
      .update(clubMembers)
      .set({ leftAt: transferredAt })
      .where(eq(clubMembers.playerId, transferredPlayerId));
    await db.insert(clubMembers).values({ playerId: transferredPlayerId, clubId: otherClubId });
  }

  assert.deepEqual((await getProfile()).body.transfers, [
    {
      fromClub: { id: clubId, name: "Aurora", logoUrl: null },
      toClub: { id: otherClubId, name: "Boreal", logoUrl: null },
      transferredAt: transferredAt.toISOString(),
    },
  ]);
});
