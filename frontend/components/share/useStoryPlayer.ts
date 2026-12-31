"use client";

import { useEffect } from "react";

import { useInvite } from "@/components/invite/useInvite";
import { mockStoryProfile } from "@/components/share/share-data";
import { getStoryPlayer, type StoryPlayer } from "@/components/share/share-view";
import { getAvatarClient } from "@/lib/avatar";
import { getPlayerProfileClient } from "@/lib/player-profile";
import type { ServerData } from "@/lib/server-list";
import { SERVER_URL } from "@/lib/server-url";
import { usePlayerAvatar3dStore } from "@/stores/playerAvatar3dStore";
import { usePlayerProfileStore } from "@/stores/playerProfileStore";

/** What the image of the Story shows about the logged in player. */
export function useStoryPlayer(): { content: ServerData<StoryPlayer>; reload: () => void } {
  const avatar = usePlayerAvatar3dStore();
  const playerProfile = usePlayerProfileStore();
  const { content: invite, reload: reloadInvite } = useInvite();

  // The club, the level or the goals may have changed since the profile was loaded.
  useEffect(() => {
    getPlayerProfileClient()?.refresh();
  }, []);

  return {
    content: getStoryPlayer({
      avatar,
      invite,
      playerProfile: SERVER_URL ? playerProfile : { failure: null, profile: mockStoryProfile },
    }),
    reload: () => {
      if (invite.status === "failed") {
        reloadInvite();
      }

      if (!avatar.isLoaded) {
        getAvatarClient()?.reload();
      }

      if (!playerProfile.profile) {
        getPlayerProfileClient()?.reload();
      }
    },
  };
}
