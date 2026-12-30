import { importWithoutStartingWorker, useIntegrationServices } from "@/integrationTests/services";
import assert from "node:assert/strict";
import { before, beforeEach, mock, test, type Mock } from "node:test";
import {
  createPlayer,
  getVipItemId,
  HOUR_IN_SECONDS,
  readNotifications,
  readPayouts,
  readPlayer,
  readPlayerItemQuantity,
} from "@/integrationTests/fixtures";
import { redisClient } from "@/lib/redis";

// The worker runs at 12:30 in São Paulo, stops, and is back at 14:10
const STOPPED_AT = new Date("2026-03-10T15:30:00.000Z");
const BACK_AT = new Date("2026-03-10T17:10:00.000Z");
const HOUR_PAID_ON_TIME = "2026031011";
const MISSED_HOUR_KEYS = ["2026031012", "2026031013"];
const FIRST_PLACE_COINS = 150;
const SECOND_PLACE_COINS = 90;

let runLeaderboardSnapshotWorkerOnce: () => Promise<void>;
let consoleWarnMock: Mock<typeof console.warn>;
let firstPlayerId: string;
let secondPlayerId: string;

useIntegrationServices({ now: STOPPED_AT });

before(async () => {
  ({ runLeaderboardSnapshotWorkerOnce } = await importWithoutStartingWorker(
    () => import("@/workers/leaderboardSnapshotWorker")
  ));
});

beforeEach(async () => {
  consoleWarnMock = mock.method(console, "warn", () => {});
  ({ playerId: firstPlayerId } = await createPlayer());
  ({ playerId: secondPlayerId } = await createPlayer());
  await saveHourRanking(HOUR_PAID_ON_TIME);
  await runLeaderboardSnapshotWorkerOnce();
  consoleWarnMock.mock.resetCalls(); // The hour before that one has no ranking
});

async function saveHourRanking(hourKey: string): Promise<void> {
  await redisClient.zadd(`leaderboard:v1:hour:${hourKey}`, 9, firstPlayerId, 4, secondPlayerId);
}

async function readPaidHourKeys(): Promise<string[]> {
  return (await readPayouts()).map(({ periodKey }) => periodKey).sort();
}

async function assertPaidHoursCount(paidHoursCount: number): Promise<void> {
  const firstPlaceVipItemId = await getVipItemId(HOUR_IN_SECONDS);

  assert.equal((await readPlayer(firstPlayerId)).coins, FIRST_PLACE_COINS * paidHoursCount);
  assert.equal((await readPlayer(secondPlayerId)).coins, SECOND_PLACE_COINS * paidHoursCount);
  assert.equal(await readPlayerItemQuantity(firstPlayerId, firstPlaceVipItemId), paidHoursCount);
  assert.equal(
    (await readNotifications(firstPlayerId)).filter(({ type }) => type === "vip_received").length,
    paidHoursCount
  );
}

test("the previous hour is paid on time, once", async () => {
  await runLeaderboardSnapshotWorkerOnce();

  assert.deepEqual(await readPaidHourKeys(), [HOUR_PAID_ON_TIME]);
  await assertPaidHoursCount(1);
});

test("the hours missed while the worker was stopped are paid once when it is back", async () => {
  await Promise.all(MISSED_HOUR_KEYS.map(saveHourRanking));
  mock.timers.setTime(BACK_AT.getTime());

  await runLeaderboardSnapshotWorkerOnce();
  await runLeaderboardSnapshotWorkerOnce();

  assert.deepEqual(await readPaidHourKeys(), [HOUR_PAID_ON_TIME, ...MISSED_HOUR_KEYS]);
  await assertPaidHoursCount(3);
  assert.equal(consoleWarnMock.mock.callCount(), 0);
});

test("workers running at the same time pay the missed hours once, also without the processed keys", async () => {
  await Promise.all(MISSED_HOUR_KEYS.map(saveHourRanking));
  mock.timers.setTime(BACK_AT.getTime());

  await Promise.all(Array.from({ length: 4 }, () => runLeaderboardSnapshotWorkerOnce()));
  await redisClient.del(
    MISSED_HOUR_KEYS.map((hourKey) => `leaderboard_reward:v1:hour_processed:${hourKey}`)
  );
  await runLeaderboardSnapshotWorkerOnce();

  assert.deepEqual(await readPaidHourKeys(), [HOUR_PAID_ON_TIME, ...MISSED_HOUR_KEYS]);
  await assertPaidHoursCount(3);
});

test("the hours whose ranking expired are skipped and logged once", async () => {
  // Back at 17:10: the hours 12, 13 and 14 are too old, 15 has no ranking and 16 is still there
  await saveHourRanking("2026031016");
  mock.timers.setTime(BACK_AT.getTime() + 3 * HOUR_IN_SECONDS * 1000);

  await Promise.all(Array.from({ length: 4 }, () => runLeaderboardSnapshotWorkerOnce()));
  await runLeaderboardSnapshotWorkerOnce();

  assert.deepEqual(await readPaidHourKeys(), [HOUR_PAID_ON_TIME, "2026031016"]);
  await assertPaidHoursCount(2);
  assert.deepEqual(
    consoleWarnMock.mock.calls.map((call) => call.arguments[0]),
    [
      "[leaderboard_reward] skipped hour without ranking (expired or no goals) hourKey=2026031015",
      "[leaderboard_reward] skipped hours with expired ranking fromHourKey=2026031012 beforeHourKey=2026031015",
    ]
  );
});
