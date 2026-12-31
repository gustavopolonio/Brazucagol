import { apiClient, type createApiClient } from "./api-client.ts";
import type { Unverified } from "./game-data-api.ts";

type ApiClient = Pick<ReturnType<typeof createApiClient>, "get">;

/** What `GET /players/me/invite` answers. */
export type PlayerInvite = {
  /** Of the invite link of the player. It never changes. */
  code: string;
  invitedCount: number;
  maxRewards: number;
  /** Never more than `maxRewards`, even when more friends were invited. */
  rewardedCount: number;
};

function isPlayerInvite(value: unknown): value is PlayerInvite {
  const invite = value as Unverified<PlayerInvite>;

  return (
    typeof invite?.code === "string" &&
    invite.code !== "" &&
    Number.isInteger(invite.invitedCount) &&
    Number.isInteger(invite.maxRewards) &&
    Number.isInteger(invite.rewardedCount)
  );
}

export function createInviteApi(client: ApiClient) {
  return {
    async getInvite(signal?: AbortSignal): Promise<PlayerInvite> {
      const response = await client.get<unknown>("/players/me/invite", { signal });

      if (!isPlayerInvite(response)) {
        throw new Error("The API answered with an invite that cannot be read");
      }

      return response;
    },
  };
}

export const inviteApi = createInviteApi(apiClient);
