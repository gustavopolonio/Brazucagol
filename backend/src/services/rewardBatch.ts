import { redisClient } from "@/lib/redis";

interface ProcessRewardBatchIfPendingParams {
  processedKey: string;
  processedTtlSeconds: number;
  processRewards: () => Promise<unknown>;
}

// The Redis key is only a cheap pre-check, written after the batch succeeds. The reward_payouts
// row is what guarantees a batch is paid once, so losing this key is harmless.
export async function processRewardBatchIfPending({
  processedKey,
  processedTtlSeconds,
  processRewards,
}: ProcessRewardBatchIfPendingParams): Promise<void> {
  const isAlreadyProcessed = await redisClient.exists(processedKey);

  if (isAlreadyProcessed) {
    return;
  }

  await processRewards();
  await redisClient.set(processedKey, "1", "EX", processedTtlSeconds);
}
