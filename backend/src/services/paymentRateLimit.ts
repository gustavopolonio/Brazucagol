import { setTimeout as wait } from "node:timers/promises";
import { PAYMENT_RATE_LIMITS } from "@/config/payments";
import { describeErrorForLog } from "@/lib/errorLogging";
import { redisClient } from "@/lib/redis";
import { buildRateLimitKey } from "@/redis/keys/rateLimit";

const REDIS_TIMEOUT_MS = 1_000;

// The window starts at the first request. Returns 0 when the request is allowed, or the milliseconds
// until the next window.
const CONSUME_RATE_LIMIT_SCRIPT = `
local requestsCount = redis.call("incr", KEYS[1])
if requestsCount == 1 then
  redis.call("pexpire", KEYS[1], ARGV[2])
end
if requestsCount > tonumber(ARGV[1]) then
  return math.max(redis.call("pttl", KEYS[1]), 1)
end
return 0
`;

interface ConsumePaymentRateLimitProps {
  limitName: keyof typeof PAYMENT_RATE_LIMITS;
  subject: string; // An IP address or the id of a player
}

// Without Redis every request is allowed: a payment must not be lost because of the limit.
export async function consumePaymentRateLimit({
  limitName,
  subject,
}: ConsumePaymentRateLimitProps): Promise<{ retryAfterMs: number }> {
  const { maxRequests, windowMs } = PAYMENT_RATE_LIMITS[limitName];

  try {
    const retryAfterMs = await Promise.race([
      redisClient.eval(
        CONSUME_RATE_LIMIT_SCRIPT,
        1,
        buildRateLimitKey(limitName, subject),
        maxRequests,
        windowMs
      ),
      wait(REDIS_TIMEOUT_MS, 0, { ref: false }),
    ]);

    return { retryAfterMs: Number(retryAfterMs) };
  } catch (error) {
    console.error(`[payment] rate limit ignored: ${describeErrorForLog(error)}`);
    return { retryAfterMs: 0 };
  }
}
