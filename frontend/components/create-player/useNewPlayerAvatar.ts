"use client";

import { useMemo } from "react";

import type { Avatar3dConfig } from "@/components/avatar3d/avatar3dConfig";
import { toNewPlayerAvatar } from "@/components/create-player/create-player-view";
import { usePlayerSession } from "@/components/session/PlayerSessionProvider";
import { useAvatarDraftStore } from "@/stores/avatarDraftStore";
import { usePlayerAvatar3dStore } from "@/stores/playerAvatar3dStore";

type NewPlayerAvatar = {
  avatar3dConfig: Avatar3dConfig;
  chooseAvatar: (avatar3dConfig: Avatar3dConfig) => void;
};

/**
 * The look of a player that does not exist yet. It is a draft until the server creates the player, so a refusal or a
 * new login does not lose it. With mock data there is no user, and the look goes straight to the game.
 */
export function useNewPlayerAvatar(): NewPlayerAvatar {
  const { userId } = usePlayerSession();
  const { draft, keepDraft } = useAvatarDraftStore();
  const { avatar3dConfig: mockAvatar3dConfig, setAvatar3dConfig } = usePlayerAvatar3dStore();
  const draftConfig = draft && draft.userId === userId ? draft.config : null;
  const chosenConfig = userId === null ? mockAvatar3dConfig : draftConfig;
  const avatar3dConfig = useMemo(() => toNewPlayerAvatar(chosenConfig), [chosenConfig]);

  return {
    avatar3dConfig,
    chooseAvatar: (nextConfig) => (userId === null ? setAvatar3dConfig(nextConfig) : keepDraft(nextConfig, userId)),
  };
}
