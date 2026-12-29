import assert from "node:assert/strict";
import { after, before, beforeEach, mock, test } from "node:test";
import Fastify, { type FastifyInstance } from "fastify";

const PLAYER_ID = "11111111-1111-4111-8111-111111111111";
const USER_ID = "22222222-2222-4222-8222-222222222222";
const ONLINE_WINDOW_MS = 60_000;
const COOLDOWNS_URL = "/players/me/cooldowns";

interface FakeState {
  session: { user: { id: string; role: string } } | null;
  hasPlayer: boolean;
  vipExpiresAt: Date | null;
  remainingMillisecondsByKey: Record<string, number>;
  scoresByKey: Record<string, string>;
  isRedisDown: boolean;
}

let state: FakeState;
let fastify: FastifyInstance;
let playerCooldownsSchema: (typeof import("@/services/playerCooldowns"))["playerCooldownsSchema"];
const redisCommands: string[] = [];

// Only the read commands exist, so any write to Redis fails the request
const fakeRedisClient = {
  pttl: async (key: string) => {
    redisCommands.push(`pttl ${key}`);

    if (state.isRedisDown) {
      throw new Error("Redis is down.");
    }

    return state.remainingMillisecondsByKey[key] ?? -2;
  },
  zscore: async (key: string, member: string) => {
    redisCommands.push(`zscore ${key} ${member}`);
    return state.scoresByKey[key] ?? null;
  },
};

function mockModule(relativePath: string, namedExports: Record<string, unknown>) {
  mock.module(new URL(relativePath, import.meta.url).href, { namedExports });
}

before(async () => {
  // Mocking env also keeps the .env file from being loaded
  mockModule("../env/index.ts", { env: { ONLINE_WINDOW_MS } });
  mockModule("../lib/drizzle.ts", { db: {} });
  mockModule("../lib/redis.ts", { redisClient: fakeRedisClient });
  mockModule("../lib/auth.ts", { auth: { api: { getSession: async () => state.session } } });

  const playerRepository = await import("@/repositories/playerRepository");
  mockModule("../repositories/playerRepository.ts", {
    ...playerRepository,
    getPlayerIdByUserId: async ({ userId }: { userId: string }) =>
      state.hasPlayer && userId === USER_ID ? { id: PLAYER_ID } : null,
    getPlayerById: async ({ playerId }: { playerId: string }) => ({
      id: playerId,
      level: 1,
      vipExpiresAt: state.vipExpiresAt,
    }),
  });

  ({ playerCooldownsSchema } = await import("@/services/playerCooldowns"));
  const { protectedRoutes } = await import("@/plugins/protectedRoutes");

  fastify = Fastify();
  fastify.register(protectedRoutes);
  await fastify.ready();
});

after(async () => {
  await fastify.close();
});

beforeEach(() => {
  redisCommands.length = 0;
  state = {
    session: { user: { id: USER_ID, role: "user" } },
    hasPlayer: true,
    vipExpiresAt: null,
    remainingMillisecondsByKey: {},
    scoresByKey: {},
    isRedisDown: false,
  };
});

async function getCooldowns() {
  const response = await fastify.inject({ method: "GET", url: COOLDOWNS_URL });
  assert.equal(response.statusCode, 200, response.body);
  return playerCooldownsSchema.parse(response.json());
}

test("returns 401 when logged out", async () => {
  state.session = null;

  const response = await fastify.inject({ method: "GET", url: COOLDOWNS_URL });

  assert.equal(response.statusCode, 401);
  assert.deepEqual(redisCommands, []);
});

test("returns 403 for an account without gameplay access", async () => {
  state.session = { user: { id: USER_ID, role: "admin" } };

  const response = await fastify.inject({ method: "GET", url: COOLDOWNS_URL });

  assert.equal(response.statusCode, 403);
});

test("returns 404 for a user without a player", async () => {
  state.hasPlayer = false;

  const response = await fastify.inject({ method: "GET", url: COOLDOWNS_URL });

  assert.equal(response.statusCode, 404);
  assert.deepEqual(response.json(), { error: "Player not found." });
  assert.deepEqual(redisCommands, []);
});

test("returns the remaining milliseconds of each action, 0 when the key is missing", async () => {
  state.remainingMillisecondsByKey = {
    [`cooldown:v1:penalty:${PLAYER_ID}`]: 412_345,
    [`cooldown:v1:free_kick:${PLAYER_ID}`]: 1,
  };

  const { remainingMilliseconds } = await getCooldowns();

  assert.deepEqual(remainingMilliseconds, { penalty: 412_345, free_kick: 1, trail: 0 });
});

test("returns 0 for a key without expiration", async () => {
  state.remainingMillisecondsByKey = { [`cooldown:v1:trail:${PLAYER_ID}`]: -1 };

  const { remainingMilliseconds } = await getCooldowns();

  assert.equal(remainingMilliseconds.trail, 0);
});

test("reads only the logged player's existing keys", async () => {
  await getCooldowns();

  assert.deepEqual([...redisCommands].sort(), [
    `pttl cooldown:v1:free_kick:${PLAYER_ID}`,
    `pttl cooldown:v1:penalty:${PLAYER_ID}`,
    `pttl cooldown:v1:trail:${PLAYER_ID}`,
    `zscore auto_goal:v1:schedule ${PLAYER_ID}`,
    `zscore gameplay:v1:online_players ${PLAYER_ID}`,
  ]);
});

test("VIP is active only while vipExpiresAt is in the future", async () => {
  assert.equal((await getCooldowns()).isVipActive, false);

  state.vipExpiresAt = new Date(Date.now() - 1_000);
  assert.equal((await getCooldowns()).isVipActive, false);

  state.vipExpiresAt = new Date(Date.now() + 60_000);
  assert.equal((await getCooldowns()).isVipActive, true);
});

test("auto goals are active only when the player is online and scheduled", async () => {
  const onlineScore = { "gameplay:v1:online_players": String(Date.now()) };
  const expiredScore = {
    "gameplay:v1:online_players": String(Date.now() - ONLINE_WINDOW_MS - 1_000),
  };
  const scheduledScore = { "auto_goal:v1:schedule": String(Date.now() + 300_000) };

  state.scoresByKey = { ...onlineScore, ...scheduledScore };
  assert.equal((await getCooldowns()).isAutoGoalActive, true);

  state.scoresByKey = onlineScore;
  assert.equal((await getCooldowns()).isAutoGoalActive, false);

  state.scoresByKey = { ...expiredScore, ...scheduledScore };
  assert.equal((await getCooldowns()).isAutoGoalActive, false);

  state.scoresByKey = scheduledScore;
  assert.equal((await getCooldowns()).isAutoGoalActive, false);
});

test("a Redis failure is a server error, not a ready action", async () => {
  state.isRedisDown = true;

  const response = await fastify.inject({ method: "GET", url: COOLDOWNS_URL });

  assert.equal(response.statusCode, 500);
});
