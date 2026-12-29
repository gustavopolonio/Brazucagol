import assert from "node:assert/strict";
import { afterEach, before, beforeEach, mock, test } from "node:test";
import { FakeRedis } from "@/testSupport/fakeRedis";
import { createModuleMocker } from "@/testSupport/mockModule";

const mockModule = createModuleMocker(import.meta.url);
const NOW_MILLISECONDS = Date.parse("2026-03-10T15:30:00.000Z");
const PLAYER_ID = "11111111-1111-4111-8111-111111111111";
const PENALTY_KEY = `cooldown:v1:penalty:${PLAYER_ID}`;
const PENALTY = { playerId: PLAYER_ID, actionType: "penalty" } as const;

const fakeRedis = new FakeRedis();
let cooldownService: typeof import("@/services/cooldown");

before(async () => {
  mockModule("../lib/redis.ts", { redisClient: fakeRedis });
  cooldownService = await import("@/services/cooldown");
});

beforeEach(() => {
  fakeRedis.clear();
  mock.timers.enable({ apis: ["Date"], now: NOW_MILLISECONDS });
});

afterEach(() => {
  mock.timers.reset();
});

test("the key follows cooldown:v1:{actionType}:{playerId}", () => {
  for (const actionType of ["penalty", "free_kick", "trail"] as const) {
    assert.equal(
      cooldownService.buildCooldownKey({ playerId: PLAYER_ID, actionType }),
      `cooldown:v1:${actionType}:${PLAYER_ID}`
    );
  }
});

test("a missing key is acquired with SET NX EX and blocks until it expires", async (testContext) => {
  const setSpy = testContext.mock.method(fakeRedis, "set");

  const firstResult = await cooldownService.tryAcquireCooldown({ ...PENALTY, ttlInSeconds: 600 });

  assert.ok("token" in firstResult && firstResult.acquired);
  assert.deepEqual(setSpy.mock.calls[0].arguments, [
    PENALTY_KEY,
    firstResult.token,
    "EX",
    600,
    "NX",
  ]);

  mock.timers.setTime(NOW_MILLISECONDS + 599_000);
  assert.deepEqual(await cooldownService.tryAcquireCooldown({ ...PENALTY, ttlInSeconds: 600 }), {
    acquired: false,
    ttlRemainingSeconds: 1,
  });

  mock.timers.setTime(NOW_MILLISECONDS + 600_000);
  const lastResult = await cooldownService.tryAcquireCooldown({ ...PENALTY, ttlInSeconds: 600 });
  assert.equal(lastResult.acquired, true);
});

test("a cooldown that expires between SET and TTL is acquired by the retry", async (testContext) => {
  await fakeRedis.set(PENALTY_KEY, "init", "EX", 1);
  testContext.mock.method(
    fakeRedis,
    "ttl",
    async () => {
      mock.timers.setTime(NOW_MILLISECONDS + 1_000);
      return -2;
    },
    { times: 1 }
  );

  const result = await cooldownService.tryAcquireCooldown({ ...PENALTY, ttlInSeconds: 600 });

  assert.equal(result.acquired, true);
  assert.equal(await fakeRedis.ttl(PENALTY_KEY), 600);
});

test("a Redis failure does not give the action", async (testContext) => {
  testContext.mock.method(console, "error", () => {});
  fakeRedis.isDown = true;

  assert.deepEqual(await cooldownService.tryAcquireCooldown({ ...PENALTY, ttlInSeconds: 600 }), {
    acquired: false,
    cooldownUnavailable: true,
  });
});

test("only the owner of the cooldown can release it", async () => {
  const result = await cooldownService.tryAcquireCooldown({ ...PENALTY, ttlInSeconds: 600 });
  assert.ok("token" in result);

  const releaseWith = (token: string) =>
    cooldownService.releaseCooldownIfTokenMatches({ ...PENALTY, token });

  assert.equal(await releaseWith("another-token"), false);
  assert.equal(await fakeRedis.exists(PENALTY_KEY), 1);
  assert.equal(await releaseWith(result.token), true);
  assert.equal(await fakeRedis.exists(PENALTY_KEY), 0);
});
