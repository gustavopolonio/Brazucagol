export type ChatErrorCode =
  | "player_not_found"
  | "recipient_not_found"
  | "message_not_found"
  | "cannot_message_self"
  | "not_in_club"
  | "muted"
  | "rate_limited";

interface ChatErrorDetails {
  retryAfterMs?: number;
  mutedUntil?: Date;
}

const HTTP_STATUS_BY_CHAT_ERROR_CODE: Record<ChatErrorCode, number> = {
  player_not_found: 404,
  recipient_not_found: 404,
  message_not_found: 404,
  cannot_message_self: 400,
  not_in_club: 403,
  muted: 403,
  rate_limited: 429,
};

// An expected refusal. Both the HTTP routes and the socket acknowledgement send `payload` to the client.
export class ChatError extends Error {
  readonly statusCode: number;
  readonly payload: { error: ChatErrorCode } & ChatErrorDetails;

  constructor(code: ChatErrorCode, details: ChatErrorDetails = {}) {
    super(code);
    this.name = "ChatError";
    this.statusCode = HTTP_STATUS_BY_CHAT_ERROR_CODE[code];
    this.payload = { error: code, ...details };
  }
}
