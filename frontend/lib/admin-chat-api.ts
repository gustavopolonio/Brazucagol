import { apiClient, type createApiClient } from "./api-client.ts";
import { isDateText, type Unverified } from "./game-data-api.ts";

type ApiClient = Pick<ReturnType<typeof createApiClient>, "delete" | "patch">;

/** An admin cannot delete private messages. */
export type ModeratedChatScope = "club" | "global";

/** Only for an admin: the API answers 403 to anyone else. */
export function createAdminChatApi(client: ApiClient) {
  return {
    /**
     * Mutes the player until the date, or lets the player write again with `null`. Returns the date that the server
     * kept, or `null` when the answer does not say it.
     */
    async setChatMute(playerId: string, mutedUntil: Date | null): Promise<Date | null> {
      const response = await client.patch<Unverified<{ chatMutedUntil: string }>>(
        `/admin/players/${encodeURIComponent(playerId)}/chat-mute`,
        { body: { until: mutedUntil?.toISOString() ?? null } },
      );
      const chatMutedUntil = response?.chatMutedUntil;

      return isDateText(chatMutedUntil) ? new Date(chatMutedUntil) : null;
    },

    async deleteMessage(scope: ModeratedChatScope, messageId: string): Promise<void> {
      await client.delete(`/admin/chat/${scope}/${encodeURIComponent(messageId)}`);
    },
  };
}

export const adminChatApi = createAdminChatApi(apiClient);
