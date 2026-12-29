export type ChatScope = "global" | "club" | "private";

export interface ChatPlayer {
  id: string;
  name: string;
  level: number | null;
  club: { name: string; logoUrl: string | null } | null;
  isDeleted: boolean;
}

interface ChatMessageBase {
  id: string;
  body: string;
  createdAt: Date;
  sender: ChatPlayer;
}

export interface GlobalChatMessagePayload extends ChatMessageBase {
  scope: "global";
}

export interface ClubChatMessagePayload extends ChatMessageBase {
  scope: "club";
  clubId: string;
}

export interface PrivateChatMessagePayload extends ChatMessageBase {
  scope: "private";
  recipientPlayerId: string;
  readAt: Date | null;
}

export type ChatMessagePayload =
  | GlobalChatMessagePayload
  | ClubChatMessagePayload
  | PrivateChatMessagePayload;
