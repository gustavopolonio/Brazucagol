import { redisClient } from "@/lib/redis";
import { buildChatRateLimitKey } from "@/redis/keys/chat";
import { type ChatScope } from "@/types/chat.types";

// `all` counts the messages of the player in every scope together.
export const CHAT_RATE_LIMITS: Record<
  ChatScope | "all",
  { maxMessages: number; windowMs: number }
> = {
  global: { maxMessages: 1, windowMs: 3_000 },
  club: { maxMessages: 1, windowMs: 1_000 },
  private: { maxMessages: 1, windowMs: 1_000 },
  all: { maxMessages: 20, windowMs: 60_000 },
};

// Checks every limit before counting, so a refused message uses none of them. Each window starts at its
// first message. Returns 0 when the message is allowed, or the milliseconds until every limit allows one.
const CONSUME_CHAT_RATE_LIMITS_SCRIPT = `
local retryAfterMs = 0
for index, key in ipairs(KEYS) do
  local messagesCount = tonumber(redis.call("get", key) or "0")
  if messagesCount >= tonumber(ARGV[index * 2 - 1]) then
    retryAfterMs = math.max(retryAfterMs, redis.call("pttl", key), 1)
  end
end
if retryAfterMs > 0 then
  return retryAfterMs
end
for index, key in ipairs(KEYS) do
  if redis.call("incr", key) == 1 then
    redis.call("pexpire", key, ARGV[index * 2])
  end
end
return 0
`;

interface ConsumeChatRateLimitProps {
  playerId: string;
  scope: ChatScope;
}

export async function consumeChatRateLimit({
  playerId,
  scope,
}: ConsumeChatRateLimitProps): Promise<{ retryAfterMs: number }> {
  const limitNames = [scope, "all"] as const;

  const retryAfterMs = await redisClient.eval(
    CONSUME_CHAT_RATE_LIMITS_SCRIPT,
    limitNames.length,
    ...limitNames.map((limitName) => buildChatRateLimitKey(limitName, playerId)),
    ...limitNames.flatMap((limitName) => [
      CHAT_RATE_LIMITS[limitName].maxMessages,
      CHAT_RATE_LIMITS[limitName].windowMs,
    ])
  );

  return { retryAfterMs: Number(retryAfterMs) };
}
