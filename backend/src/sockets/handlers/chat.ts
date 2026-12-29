import { Socket } from "socket.io";
import { sendChatMessage, sendChatMessageSchema } from "@/services/chat";
import { ChatError } from "@/services/chatError";
import { type ChatMessagePayload } from "@/types/chat.types";

type ChatSendAcknowledgement =
  | { ok: true; message: ChatMessagePayload }
  | ({ ok: false } & (
      | ChatError["payload"]
      | { error: "invalid_payload"; issues: { path: string; message: string }[] }
      | { error: "internal_error" }
    ));

async function processChatSend(
  socket: Socket,
  playerId: string,
  payload: unknown
): Promise<ChatSendAcknowledgement> {
  const parsedPayload = sendChatMessageSchema.safeParse(payload);

  if (!parsedPayload.success) {
    return {
      ok: false,
      error: "invalid_payload",
      issues: parsedPayload.error.issues.map((issue) => ({
        path: issue.path.join("."),
        message: issue.message,
      })),
    };
  }

  try {
    const message = await sendChatMessage({ playerId, input: parsedPayload.data });
    return { ok: true, message };
  } catch (error) {
    if (error instanceof ChatError) {
      return { ok: false, ...error.payload };
    }

    console.error("Failed to send chat message", { socketId: socket.id, playerId }, error);
    return { ok: false, error: "internal_error" };
  }
}

export function registerChatHandlers(socket: Socket): void {
  socket.on("chat:send", async (payload: unknown, acknowledge: unknown) => {
    const playerId = socket.data.playerId;

    if (!playerId) {
      return;
    }

    const acknowledgement = await processChatSend(socket, playerId, payload);

    if (typeof acknowledge === "function") {
      acknowledge(acknowledgement);
    }
  });
}
