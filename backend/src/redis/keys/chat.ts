import { type ChatScope } from "@/types/chat.types";

export function buildChatRateLimitKey(scope: ChatScope | "all", playerId: string) {
  return `chat:v1:ratelimit:${scope}:${playerId}`;
}
