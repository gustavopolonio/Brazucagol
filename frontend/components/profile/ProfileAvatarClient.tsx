"use client";

import Image from "next/image";
import { useState } from "react";

import {
  DEFAULT_AVATAR_3D_CONFIG,
} from "@/components/avatar3d/avatar3dConfig";
import { Avatar3dEditor } from "@/components/avatar3d/Avatar3dEditor";
import { Avatar3dViewer } from "@/components/avatar3d/Avatar3dViewer";
import { usePlayerAvatar3dStore } from "@/stores/playerAvatar3dStore";

import {
  AVATAR_BACKGROUND_OPTIONS,
  DEFAULT_PLAYER_AVATAR_CONFIG,
  normalizePlayerAvatarConfig,
  type PlayerAvatarConfig,
} from "@/components/avatar/avatarOptions";
import { PlayerAvatarBackgroundEditor } from "@/components/avatar/PlayerAvatarBackgroundEditor";
import { ProfileAvatarActionMenu } from "@/components/profile/ProfileAvatarActionMenu";
import { usePlayerAvatarStore } from "@/stores/playerAvatarStore";

type ProfileAvatarClientProps = {
  avatarClassName?: string;
  isViewingOwnProfile: boolean;
  playerName: string;
};

export function ProfileAvatarClient({
  avatarClassName,
  isViewingOwnProfile,
  playerName,
}: Readonly<ProfileAvatarClientProps>) {
  const [isBackgroundEditorOpen, setIsBackgroundEditorOpen] = useState(false);
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const currentPlayerAvatarConfig = usePlayerAvatarStore(
    (state) => state.avatarConfig,
  );
  const setAvatarConfig = usePlayerAvatarStore((state) => state.setAvatarConfig);
  const avatarConfig = isViewingOwnProfile
    ? currentPlayerAvatarConfig
    : DEFAULT_PLAYER_AVATAR_CONFIG;

  const avatar3dConfig = usePlayerAvatar3dStore((state) => state.avatar3dConfig);
  const ownedOptionIds = usePlayerAvatar3dStore((state) => state.ownedOptionIds);
  const setAvatar3dConfig = usePlayerAvatar3dStore((state) => state.setAvatar3dConfig);
  const buyAvatar3dOption = usePlayerAvatar3dStore((state) => state.buyOption);
  const displayedAvatar3dConfig = isViewingOwnProfile ? avatar3dConfig : DEFAULT_AVATAR_3D_CONFIG;
  // Mock until the club roles exist: only the player's own avatar wears the captain's armband.
  const isCaptain = isViewingOwnProfile;
  const backgroundImageUrl =
    AVATAR_BACKGROUND_OPTIONS.find((option) => option.id === avatarConfig.backgroundId)?.imageUrl ??
    AVATAR_BACKGROUND_OPTIONS[0].imageUrl;

  function handleSaveAvatarConfig(nextConfig: PlayerAvatarConfig) {
    setAvatarConfig(normalizePlayerAvatarConfig(nextConfig));
  }

  return (
    <>
      <ProfileAvatarActionMenu
        isViewingOwnProfile={isViewingOwnProfile}
        onEditBackground={() => setIsBackgroundEditorOpen(true)}
        onEditPlayer={() => setIsEditorOpen(true)}
        playerName={playerName}
      />

      <div className={`relative aspect-square w-full overflow-hidden ${avatarClassName ?? ""}`}>
        {backgroundImageUrl ? (
          <Image alt="" className="object-cover" fill priority sizes="360px" src={backgroundImageUrl} />
        ) : null}
        <Avatar3dViewer
          animation="idle"
          className="absolute inset-0 h-full w-full"
          config={displayedAvatar3dConfig}
          headroom={0.17}
          isCaptain={isCaptain}
          isPaused={isEditorOpen}
        />
      </div>

      {isViewingOwnProfile && isEditorOpen ? (
        <Avatar3dEditor
          currentConfig={avatar3dConfig}
          isCaptain={isCaptain}
          onBuyOption={buyAvatar3dOption}
          onClose={() => setIsEditorOpen(false)}
          onSave={setAvatar3dConfig}
          open
          ownedOptionIds={ownedOptionIds}
        />
      ) : null}

      {isViewingOwnProfile && isBackgroundEditorOpen ? (
        <PlayerAvatarBackgroundEditor
          currentConfig={avatarConfig}
          onClose={() => setIsBackgroundEditorOpen(false)}
          onSave={handleSaveAvatarConfig}
          open
        />
      ) : null}
    </>
  );
}
