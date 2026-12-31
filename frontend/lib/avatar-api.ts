import type { Avatar3dConfig } from "../components/avatar3d/avatar3dConfig.ts";
import { completeAvatar3dConfig } from "../components/avatar3d/avatar3dOptions.ts";
import { apiClient, type createApiClient } from "./api-client.ts";
import { readList, type Unverified } from "./game-data-api.ts";

type ApiClient = Pick<ReturnType<typeof createApiClient>, "delete" | "get" | "post" | "put">;

/** The version of the avatars that the API accepts and answers. */
const AVATAR_CONFIG_VERSION = 2;
const REQUEST_TIMEOUT_MILLISECONDS = 10_000;

type AvatarPayload = Avatar3dConfig & { version: typeof AVATAR_CONFIG_VERSION };

export type SavedAvatar = {
  config: Avatar3dConfig;
  id: string;
  name: string;
};

type SavedAvatarPayload = Omit<SavedAvatar, "config"> & { config: AvatarPayload };

export function toAvatarPayload(config: Avatar3dConfig): AvatarPayload {
  return { ...config, version: AVATAR_CONFIG_VERSION };
}

function isAvatarPayload(value: unknown): value is AvatarPayload {
  return (value as Unverified<AvatarPayload>)?.version === AVATAR_CONFIG_VERSION;
}

function isSavedAvatarPayload(value: unknown): value is SavedAvatarPayload {
  const savedAvatar = value as Unverified<SavedAvatarPayload>;

  return (
    typeof savedAvatar?.id === "string" && typeof savedAvatar.name === "string" && isAvatarPayload(savedAvatar.config)
  );
}

/** Throws when it cannot be read: the default avatar in its place could be saved over the one of the player. */
function readAvatar(response: Unverified<{ avatar: unknown }>): Avatar3dConfig {
  if (!isAvatarPayload(response?.avatar)) {
    throw new Error("The API answered with an avatar that cannot be read");
  }

  return completeAvatar3dConfig(response.avatar);
}

export function createAvatarApi(client: ApiClient) {
  const getTimeoutSignal = () => AbortSignal.timeout(REQUEST_TIMEOUT_MILLISECONDS);

  return {
    /** The avatar in use. A player that never saved one has the default. */
    async getAvatar(): Promise<Avatar3dConfig> {
      const response = await client.get<Unverified<{ avatar: unknown }>>("/players/me/avatar", {
        signal: getTimeoutSignal(),
      });

      return response?.avatar === null ? completeAvatar3dConfig(null) : readAvatar(response);
    },

    async saveAvatar(config: Avatar3dConfig): Promise<Avatar3dConfig> {
      return readAvatar(
        await client.put<Unverified<{ avatar: unknown }>>("/players/me/avatar", { body: { avatar: toAvatarPayload(config) }, signal: getTimeoutSignal() }),
      );
    },

    /** From the oldest to the newest. */
    async getSavedAvatars(signal?: AbortSignal): Promise<SavedAvatar[]> {
      const response = await client.get<Unverified<{ savedAvatars: unknown }>>("/players/me/avatars", { signal });

      return readList(response?.savedAvatars, isSavedAvatarPayload).map(({ config, id, name }) => ({
        config: completeAvatar3dConfig(config),
        id,
        name,
      }));
    },

    async createSavedAvatar(name: string, config: Avatar3dConfig): Promise<void> {
      await client.post("/players/me/avatars", {
        body: { config: toAvatarPayload(config), name },
        signal: getTimeoutSignal(),
      });
    },

    /** Returns the avatar that is in use now. */
    async equipSavedAvatar(savedAvatarId: string): Promise<Avatar3dConfig> {
      return readAvatar(
        await client.post<Unverified<{ avatar: unknown }>>(`/players/me/avatars/${encodeURIComponent(savedAvatarId)}/equip`, {
          signal: getTimeoutSignal(),
        }),
      );
    },

    async deleteSavedAvatar(savedAvatarId: string): Promise<void> {
      await client.delete(`/players/me/avatars/${encodeURIComponent(savedAvatarId)}`, { signal: getTimeoutSignal() });
    },
  };
}

export type AvatarApi = ReturnType<typeof createAvatarApi>;

export const avatarApi = createAvatarApi(apiClient);
