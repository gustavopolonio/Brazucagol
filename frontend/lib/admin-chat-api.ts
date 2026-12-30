import { apiClient, type createApiClient } from "./api-client.ts";
import { isDateText, readList, type Unverified } from "./game-data-api.ts";
import type { ListStart } from "./growing-list.ts";

type ApiClient = Pick<ReturnType<typeof createApiClient>, "delete" | "get" | "patch">;

/** The most entries that each list of the administration returns at once. */
const MAX_ENTRIES_PER_REQUEST = 100;

/** The same limits as `backend/src/routes/adminChat.ts` and `adminPlayers.ts`. */
export const MAX_ADMIN_SEARCH_LENGTH = 100;
export const MAX_MUTE_REASON_LENGTH = 300;

/** An admin cannot read nor delete private messages. */
export type ModeratedChatScope = "club" | "global";

export type ChatMessageFilters = {
  /** `null` for every club. Only used in the chats of the clubs. */
  clubId: string | null;
  scope: ModeratedChatScope;
  /** A part of the text of the message, or an empty text. */
  search: string;
};

/** One message of `GET /admin/chat/global` or `GET /admin/chat/club`, which have the deleted ones too. */
export type AdminChatMessage = {
  /** Plain text: never render it as HTML. */
  body: string;
  /** The club of the chat, or `null` in the global one. */
  club: { id: string; name: string } | null;
  createdAt: string;
  id: string;
  isDeleted: boolean;
  scope: ModeratedChatScope;
  /** A deleted player has a placeholder as the name. */
  sender: { id: string; name: string };
};

/** One mute of `GET /admin/chat/mutes` that did not end yet. */
export type ActiveChatMute = {
  /** `null` when it is not known, such as in a mute from before the API kept it. */
  chatMutedBy: { name: string } | null;
  chatMutedUntil: string;
  /** `null` only in a mute from before the reason was required. */
  chatMuteReason: string | null;
  player: { id: string; name: string };
};

/** One player of `GET /admin/players`. */
export type FoundPlayer = {
  club: { name: string } | null;
  id: string;
  name: string;
};

export type NewChatMute = {
  /** Cannot be empty. */
  reason: string;
  until: Date;
};

type PagedResponse = {
  total: number;
};

function isNamed(value: unknown): value is { name: string } {
  return typeof (value as Unverified<{ name: string }>)?.name === "string";
}

function isNamedWithId(value: unknown): value is { id: string; name: string } {
  return isNamed(value) && typeof (value as Unverified<{ id: string }>)?.id === "string";
}

function isAdminChatMessage(value: unknown): value is AdminChatMessage {
  const message = value as Unverified<AdminChatMessage>;

  return (
    typeof message?.id === "string" &&
    typeof message.body === "string" &&
    isDateText(message.createdAt) &&
    typeof message.isDeleted === "boolean" &&
    isNamedWithId(message.sender) &&
    (message.scope === "global" || (message.scope === "club" && isNamedWithId(message.club)))
  );
}

function isActiveChatMute(value: unknown): value is ActiveChatMute {
  const chatMute = value as Unverified<ActiveChatMute>;

  return (
    isNamedWithId(chatMute?.player) &&
    isDateText(chatMute?.chatMutedUntil) &&
    (chatMute.chatMuteReason === null || typeof chatMute.chatMuteReason === "string") &&
    (chatMute.chatMutedBy === null || isNamed(chatMute.chatMutedBy))
  );
}

function isFoundPlayer(value: unknown): value is FoundPlayer {
  const player = value as Unverified<FoundPlayer>;

  return isNamedWithId(value) && (player?.club === null || isNamed(player?.club));
}

/** Only for an admin: the API answers 403 to anyone else. */
export function createAdminChatApi(client: ApiClient) {
  /** The first `count` entries of an endpoint that is asked by the number of the page. */
  async function getFirstEntries<Entry>(
    path: `/${string}`,
    listName: "mutes" | "players",
    isEntry: (value: unknown) => value is Entry,
    count: number,
    { search, signal }: { search?: string; signal?: AbortSignal },
  ): Promise<ListStart<Entry>> {
    // The same in every request, because the server finds the start of a page with it.
    const limit = Math.min(count, MAX_ENTRIES_PER_REQUEST);
    const entries: Entry[] = [];
    let total = 0;

    for (let page = 1; (page - 1) * limit < count; page += 1) {
      const response = await client.get<Unverified<PagedResponse & Record<typeof listName, unknown[]>>>(path, {
        query: { limit, page, search },
        signal,
      });

      entries.push(...readList(response?.[listName], isEntry));
      total = typeof response?.total === "number" ? response.total : 0;

      if (page * limit >= total) {
        break;
      }
    }

    return { hasMore: total > count, items: entries.slice(0, count) };
  }

  return {
    /** The `count` latest messages, from the newest one to the oldest one. */
    async getLatestMessages(
      { clubId, scope, search }: ChatMessageFilters,
      count: number,
      signal?: AbortSignal,
    ): Promise<ListStart<AdminChatMessage>> {
      const messages: AdminChatMessage[] = [];
      let before: string | null = null;

      for (let missingCount = count; missingCount > 0; missingCount -= MAX_ENTRIES_PER_REQUEST) {
        const response: Unverified<{ messages: unknown[]; nextBefore: string | null }> = await client.get(
          `/admin/chat/${scope}`,
          {
            query: {
              before,
              // The API refuses it in the global chat, and refuses an empty search.
              clubId: scope === "club" ? clubId : null,
              limit: Math.min(missingCount, MAX_ENTRIES_PER_REQUEST),
              search: search || null,
            },
            signal,
          },
        );

        messages.push(...readList(response?.messages, isAdminChatMessage));
        before = typeof response?.nextBefore === "string" ? response.nextBefore : null;

        if (before === null) {
          break;
        }
      }

      return { hasMore: before !== null, items: messages };
    },

    async deleteMessage(scope: ModeratedChatScope, messageId: string): Promise<void> {
      await client.delete(`/admin/chat/${scope}/${encodeURIComponent(messageId)}`);
    },

    /** The `count` mutes that end first. */
    getActiveMutes(count: number, signal?: AbortSignal): Promise<ListStart<ActiveChatMute>> {
      return getFirstEntries("/admin/chat/mutes", "mutes", isActiveChatMute, count, { signal });
    },

    /** The players that have `search`, which cannot be empty, in the name. The shortest names come first. */
    findPlayers(search: string, count: number, signal?: AbortSignal): Promise<ListStart<FoundPlayer>> {
      return getFirstEntries("/admin/players", "players", isFoundPlayer, count, { search, signal });
    },

    /**
     * Mutes the player, or lets the player write again with `null`. Returns the date that the server kept, or `null`
     * when the answer does not say it.
     */
    async setChatMute(playerId: string, chatMute: NewChatMute | null): Promise<Date | null> {
      const response = await client.patch<Unverified<{ chatMutedUntil: string }>>(
        `/admin/players/${encodeURIComponent(playerId)}/chat-mute`,
        { body: chatMute ? { reason: chatMute.reason, until: chatMute.until.toISOString() } : { until: null } },
      );
      const chatMutedUntil = response?.chatMutedUntil;

      return isDateText(chatMutedUntil) ? new Date(chatMutedUntil) : null;
    },
  };
}

export type AdminChatApi = ReturnType<typeof createAdminChatApi>;

export const adminChatApi = createAdminChatApi(apiClient);
