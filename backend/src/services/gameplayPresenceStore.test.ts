import assert from "node:assert/strict";
import { afterEach, before, beforeEach, mock, test } from "node:test";
import { FakeRedis } from "@/testSupport/fakeRedis";
import { createModuleMocker } from "@/testSupport/mockModule";

const mockModule = createModuleMocker(import.meta.url);
const NOW_MILLISECONDS = Date.parse("2026-03-10T15:30:00.000Z");
const ONLINE_WINDOW_MS = 60_000;
const PLAYER_ID = "11111111-1111-4111-8111-111111111111";
const ONLINE_PLAYERS_KEY = "gameplay:v1:online_players";
const SCHEDULE_KEY = "auto_goal:v1:schedule";
const COOLDOWN_KEYS = ["penalty", "free_kick", "trail"].map(
  (actionType) => `cooldown:v1:${actionType}:${PLAYER_ID}`
);

const fakeRedis = new FakeRedis();
let vipExpiresAt: Date | null;
let isDatabaseDown: boolean;
let presenceStore: typeof import("@/services/gameplayPresenceStore");

before(async () => {
  mockModule("../env/index.ts", {
    env: { COOLDOWN_STANDARD_SECONDS: 600, COOLDOWN_VIP_SECONDS: 300, ONLINE_WINDOW_MS },
  });
  mockModule("../lib/drizzle.ts", { db: {} });
  mockModule("../lib/redis.ts", { redisClient: fakeRedis });
  mockModule("../repositories/playerRepository.ts", {
    getPlayerById: async ({ playerId }: { playerId: string }) => {
      if (isDatabaseDown) {
        throw new Error("Database is down.");
      }

      return playerId === PLAYER_ID ? { id: PLAYER_ID, level: 1, vipExpiresAt } : null;
    },
  });
  presenceStore = await import("@/services/gameplayPresenceStore");
});

beforeEach(() => {
  fakeRedis.clear();
  vipExpiresAt = null;
  isDatabaseDown = false;
  mock.timers.enable({ apis: ["Date"], now: NOW_MILLISECONDS });
});

afterEach(() => {
  mock.timers.reset();
});

async function assertPresence(expected: {
  lastSeen: number | null;
  nextAutoGoal: number | null;
  cooldownSeconds: number;
}) {
  const toScore = (value: number | null) => (value === null ? null : String(value));
  assert.equal(await fakeRedis.zscore(ONLINE_PLAYERS_KEY, PLAYER_ID), toScore(expected.lastSeen));
  assert.equal(await fakeRedis.zscore(SCHEDULE_KEY, PLAYER_ID), toScore(expected.nextAutoGoal));

  for (const cooldownKey of COOLDOWN_KEYS) {
    assert.equal(await fakeRedis.ttl(cooldownKey), expected.cooldownSeconds);
  }
}

const MISSING_KEY_TTL = -2;
const NO_PRESENCE = {
  lastSeen: null,
  nextAutoGoal: null,
  cooldownSeconds: MISSING_KEY_TTL,
};

test("login starts every cooldown from the beginning", async () => {
  await presenceStore.startGameplayPresence(PLAYER_ID);

  await assertPresence({
    lastSeen: NOW_MILLISECONDS,
    nextAutoGoal: NOW_MILLISECONDS + 600_000,
    cooldownSeconds: 600,
  });
});

test("login of a VIP player starts cooldowns of 5 minutes", async () => {
  vipExpiresAt = new Date(NOW_MILLISECONDS + 1);

  await presenceStore.startGameplayPresence(PLAYER_ID);

  await assertPresence({
    lastSeen: NOW_MILLISECONDS,
    nextAutoGoal: NOW_MILLISECONDS + 300_000,
    cooldownSeconds: 300,
  });
});

test("a second connection keeps the running cooldowns and the schedule", async () => {
  await presenceStore.startGameplayPresence(PLAYER_ID);

  mock.timers.setTime(NOW_MILLISECONDS + 100_000);
  await presenceStore.startGameplayPresence(PLAYER_ID);

  await assertPresence({
    lastSeen: NOW_MILLISECONDS + 100_000,
    nextAutoGoal: NOW_MILLISECONDS + 600_000,
    cooldownSeconds: 500,
  });
});

test("a heartbeat only refreshes the last seen time", async () => {
  await presenceStore.startGameplayPresence(PLAYER_ID);

  mock.timers.setTime(NOW_MILLISECONDS + 30_000);
  await presenceStore.refreshGameplayPresence(PLAYER_ID);
  await presenceStore.refreshGameplayPresence(PLAYER_ID); // Same millisecond

  await assertPresence({
    lastSeen: NOW_MILLISECONDS + 30_000,
    nextAutoGoal: NOW_MILLISECONDS + 600_000,
    cooldownSeconds: 570,
  });
});

test("a heartbeat of a player removed as offline starts everything again", async () => {
  await presenceStore.refreshGameplayPresence(PLAYER_ID);

  await assertPresence({
    lastSeen: NOW_MILLISECONDS,
    nextAutoGoal: NOW_MILLISECONDS + 600_000,
    cooldownSeconds: 600,
  });
});

test("a player whose presence cannot be restored stays offline", async (testContext) => {
  testContext.mock.method(console, "error", () => {});
  isDatabaseDown = true;

  await presenceStore.refreshGameplayPresence(PLAYER_ID);

  await assertPresence(NO_PRESENCE);
});

test("clearing the presence removes the schedule and the manual cooldowns", async () => {
  await presenceStore.startGameplayPresence(PLAYER_ID);

  await presenceStore.clearGameplayPresence(PLAYER_ID);

  await assertPresence(NO_PRESENCE);
});

test("a player is online while the last seen time is inside the online window", async () => {
  assert.equal(await presenceStore.isPlayerOffline(PLAYER_ID), true);

  await presenceStore.startGameplayPresence(PLAYER_ID);
  const isOfflineAfter = (milliseconds: number) =>
    presenceStore.isPlayerOffline(PLAYER_ID, NOW_MILLISECONDS + milliseconds);

  assert.equal(await isOfflineAfter(ONLINE_WINDOW_MS), false);
  assert.equal(await isOfflineAfter(ONLINE_WINDOW_MS + 1), true);
});
