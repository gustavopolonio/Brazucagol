"use client";

import { useEffect, useMemo } from "react";

import { toPlayerProfileData } from "@/components/profile/profile-view";
import { demoPlayerProfileData } from "@/components/profile/profileDemoData";
import type { PlayerProfileData } from "@/components/profile/profileTypes";
import { usePlayerProfile } from "@/components/session/usePlayerProfile";
import { useServerData } from "@/components/session/useServerData";
import { getGameSocketClient } from "@/lib/game-socket";
import { keepLastData } from "@/lib/keep-last-data";
import { publicProfileApi } from "@/lib/public-profile-api";
import { startScreenRefresh } from "@/lib/screen-refresh";
import type { ServerData, ServerList } from "@/lib/server-list";
import { SERVER_URL } from "@/lib/server-url";

type Profile = {
  /** `null` when the player does not exist or was deleted. */
  content: ServerData<PlayerProfileData | null>;
  /** The profile could not be loaded again, so it may miss the last goals. */
  isOutdated: boolean;
  /** Loads the profile again and keeps the current one on the screen until then. */
  refresh: () => void;
  reload: () => void;
};

type OwnPlayerId = {
  /** One item. */
  list: ServerList<string>;
  reload: () => void;
};

/** The own profile is also loaded again after each goal of the player and after a reconnection. */
function useServerProfile(playerId: string, isViewingOwnProfile: boolean): Profile {
  const loadProfile = useMemo(
    () =>
      keepLastData(async (signal): Promise<PlayerProfileData | null> => {
        const profile = await publicProfileApi.getPublicProfile(playerId, signal);

        return profile && toPlayerProfileData(profile);
      }),
    [playerId],
  );
  const { content, refresh, reload } = useServerData(loadProfile, "Não foi possível carregar o perfil.");
  const isReady = content.status === "ready";

  useEffect(() => {
    if (!isViewingOwnProfile) {
      return;
    }

    return startScreenRefresh({
      listen: (socketClient, onChange) =>
        socketClient.on("goal_result", ({ status }) => {
          if (status === "scored") {
            onChange();
          }
        }),
      refresh: () => void refresh(),
      socketClient: getGameSocketClient(),
    });
  }, [isViewingOwnProfile, refresh]);

  return {
    content: isReady ? { data: content.data.data, status: "ready" } : content,
    isOutdated: isReady && content.data.isOutdated,
    refresh: () => void refresh(),
    reload,
  };
}

const MOCK_PROFILE: Profile = {
  content: { data: demoPlayerProfileData, status: "ready" },
  isOutdated: false,
  refresh: () => {},
  reload: () => {},
};

const MOCK_OWN_PLAYER_ID: OwnPlayerId = {
  list: { items: ["mock-player"], status: "ready" },
  reload: () => {},
};

export const useProfile: (playerId: string, isViewingOwnProfile: boolean) => Profile = SERVER_URL
  ? useServerProfile
  : () => MOCK_PROFILE;

export const useOwnPlayerId: () => OwnPlayerId = SERVER_URL
  ? () => usePlayerProfile(({ id }) => id)
  : () => MOCK_OWN_PLAYER_ID;
