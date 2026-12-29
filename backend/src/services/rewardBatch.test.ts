import assert from "node:assert/strict";
import { before, beforeEach, mock, test } from "node:test";
import { FakeRedis } from "@/testSupport/fakeRedis";
import { createModuleMocker } from "@/testSupport/mockModule";

const mockModule = createModuleMocker(import.meta.url);
const PROCESSED_KEY = "leaderboard_reward:v1:hour_processed:2026031011";

const fakeRedis = new FakeRedis();
let processRewardBatchIfPending: (typeof import("@/services/rewardBatch"))["processRewardBatchIfPending"];

before(async () => {
  mockModule("../lib/redis.ts", { redisClient: fakeRedis });
  ({ processRewardBatchIfPending } = await import("@/services/rewardBatch"));
});

beforeEach(() => {
  fakeRedis.clear();
});

test("a batch is processed again until it succeeds, and then no more", async () => {
  const processRewards = mock.fn(async () => {
    if (processRewards.mock.callCount() === 0) {
      throw new Error("Database is down.");
    }
  });
  const runBatch = () =>
    processRewardBatchIfPending({
      processedKey: PROCESSED_KEY,
      processedTtlSeconds: 60,
      processRewards,
    });

  await assert.rejects(runBatch());
  await runBatch();
  await runBatch();

  assert.equal(processRewards.mock.callCount(), 2);
});

test("a batch with nobody to pay is checked again", async () => {
  const processRewards = mock.fn(async () => ({ isPaid: false }));
  const runBatch = () =>
    processRewardBatchIfPending({
      processedKey: PROCESSED_KEY,
      processedTtlSeconds: 60,
      processRewards,
      isBatchPaid: (result) => result.isPaid,
    });

  await runBatch();
  await runBatch();

  assert.equal(processRewards.mock.callCount(), 2);
});
