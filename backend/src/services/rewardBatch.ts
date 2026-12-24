import { redisClient } from "@/lib/redis";

interface ProcessRewardBatchIfPendingParams<RewardBatchResult> {
  processedKey: string;
  processedTtlSeconds: number;
  processRewards: () => Promise<RewardBatchResult>;
  // When it returns false the key is not written, so the batch is checked again on the next tick.
  isBatchPaid?: (result: RewardBatchResult) => boolean;
}

// The Redis key is only a cheap pre-check, written after the batch succeeds. The reward_payouts
// row is what guarantees a batch is paid once, so losing this key is harmless.
export async function processRewardBatchIfPending<RewardBatchResult>({
  processedKey,
  processedTtlSeconds,
  processRewards,
  isBatchPaid = () => true,
}: ProcessRewardBatchIfPendingParams<RewardBatchResult>): Promise<void> {
  const isAlreadyProcessed = await redisClient.exists(processedKey);

  if (isAlreadyProcessed) {
    return;
  }

  const result = await processRewards();

  if (!isBatchPaid(result)) {
    return;
  }

  await redisClient.set(processedKey, "1", "EX", processedTtlSeconds);
}
