import type { ActiveChatMute, AdminChatApi, AdminChatMessage, FoundPlayer } from "@/lib/admin-chat-api";
import type { ListStart } from "@/lib/growing-list";

const MOCK_ADMIN_NAME = "Administração";

const mockPlayers: FoundPlayer[] = [
  { club: { name: "Cruzeiro" }, id: "canhotinha10", name: "Canhotinha10" },
  { club: { name: "Bahia" }, id: "zagueirao", name: "Zagueirão" },
  { club: null, id: "sem-clube", name: "Craque sem clube" },
];

const [firstPlayer, secondPlayer, thirdPlayer] = mockPlayers;

let mockMessages: AdminChatMessage[] = [
  {
    body: "Compro VIP, chama no privado!!!",
    club: null,
    createdAt: "2026-04-18T22:41:00.000Z",
    id: "global-3",
    isDeleted: false,
    scope: "global",
    sender: thirdPlayer,
  },
  {
    body: "Mensagem que já foi apagada.",
    club: null,
    createdAt: "2026-04-18T22:40:00.000Z",
    id: "global-2",
    isDeleted: true,
    scope: "global",
    sender: thirdPlayer,
  },
  {
    body: "Boa rodada para todo mundo!",
    club: null,
    createdAt: "2026-04-18T22:35:00.000Z",
    id: "global-1",
    isDeleted: false,
    scope: "global",
    sender: firstPlayer,
  },
  {
    body: "Hoje precisamos de mais três gols.",
    club: { id: "bahia", name: "Bahia" },
    createdAt: "2026-04-18T22:30:00.000Z",
    id: "club-1",
    isDeleted: false,
    scope: "club",
    sender: secondPlayer,
  },
];

let mockMutes: ActiveChatMute[] = [
  {
    chatMutedBy: { name: MOCK_ADMIN_NAME },
    chatMutedUntil: "2099-01-10T22:00:00.000Z",
    chatMuteReason: "Propaganda no chat global",
    player: thirdPlayer,
  },
];

function hasText(text: string, search: string): boolean {
  return text.toLowerCase().includes(search.toLowerCase());
}

function toListStart<Item>(items: Item[], count: number): ListStart<Item> {
  return { hasMore: items.length > count, items: items.slice(0, count) };
}

/** Keeps the changes only until the page is reloaded. */
export const mockAdminChatApi: AdminChatApi = {
  async deleteMessage(scope, messageId) {
    mockMessages = mockMessages.map((message) =>
      message.scope === scope && message.id === messageId ? { ...message, isDeleted: true } : message,
    );
  },
  findPlayers: async (search, count) => toListStart(mockPlayers.filter(({ name }) => hasText(name, search)), count),
  getActiveMutes: async (count) => toListStart(mockMutes, count),
  // The clubs of the filter are other mock data, so it does nothing here.
  getLatestMessages: async ({ scope, search }, count) =>
    toListStart(mockMessages.filter((message) => message.scope === scope && hasText(message.body, search)), count),
  async setChatMute(playerId, chatMute) {
    const player = mockPlayers.find(({ id }) => id === playerId);
    mockMutes = mockMutes.filter((mute) => mute.player.id !== playerId);

    if (player && chatMute) {
      mockMutes.push({
        chatMutedBy: { name: MOCK_ADMIN_NAME },
        chatMutedUntil: chatMute.until.toISOString(),
        chatMuteReason: chatMute.reason,
        player,
      });
    }

    return chatMute?.until ?? null;
  },
};
