import { apiClient } from "@/lib/api-client";
import { createChatApi } from "@/lib/chat-api";
import { createChatClient, type ChatClient } from "@/lib/chat-client";
import { getGameSocketClient } from "@/lib/game-socket";
import { createNotificationsApi } from "@/lib/notifications-api";
import { createNotificationsClient, type NotificationsClient } from "@/lib/notifications-client";
import { watchSessionRefusals } from "@/lib/session-refusal";

type MessagesClients = {
  chatClient: ChatClient;
  notificationsClient: NotificationsClient;
};

let messagesClients: MessagesClients | null = null;
let handleSessionRefused = () => {};

/** The only ones of the app. `null` outside the browser and when the app runs on mock data. */
export function getMessagesClients(): MessagesClients | null {
  const socketClient = getGameSocketClient();

  if (!socketClient) {
    return null;
  }

  if (!messagesClients) {
    const watchedApiClient = watchSessionRefusals(apiClient, () => handleSessionRefused());

    messagesClients = {
      chatClient: createChatClient({
        api: createChatApi(watchedApiClient),
        isPageVisible: () => document.visibilityState === "visible",
        socketClient,
      }),
      notificationsClient: createNotificationsClient({ api: createNotificationsApi(watchedApiClient), socketClient }),
    };
  }

  return messagesClients;
}

/** Starts the chat and the notifications. Returns the function that stops them. */
export function startMessages(onSessionRefused: () => void): () => void {
  const clients = getMessagesClients();

  handleSessionRefused = onSessionRefused;
  clients?.chatClient.start();
  clients?.notificationsClient.start();

  return () => {
    clients?.chatClient.stop();
    clients?.notificationsClient.stop();
  };
}
