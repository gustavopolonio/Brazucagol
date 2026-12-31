"use client";

import Image from "next/image";
import { useState } from "react";

import {
  DEFAULT_AVATAR_3D_CONFIG,
  type Avatar3dConfig,
  type Avatar3dKit,
} from "@/components/avatar3d/avatar3dConfig";
import { Avatar3dEditor } from "@/components/avatar3d/Avatar3dEditor";
import { getAvatar3dBackgroundImageUrl } from "@/components/avatar3d/avatar3dOptions";
import { Avatar3dViewer } from "@/components/avatar3d/Avatar3dViewer";
import { useAvatarDraftStore } from "@/stores/avatarDraftStore";
import { usePlayerAvatar3dStore } from "@/stores/playerAvatar3dStore";

import { PlayerAvatarBackgroundEditor } from "@/components/avatar/PlayerAvatarBackgroundEditor";
import { ProfileAvatarActionMenu } from "@/components/profile/ProfileAvatarActionMenu";
import { usePlayerSession } from "@/components/session/PlayerSessionProvider";
import { ServerFailure } from "@/components/ui/ServerDataContent";
import { getAvatarClient } from "@/lib/avatar";
import { getAvatarErrorFeedback, type AvatarAction } from "@/lib/avatar-messages";
import { SERVER_URL } from "@/lib/server-url";
import { isSessionRefusal } from "@/lib/session-refusal";
import type { ActionFeedback } from "@/lib/transfer-messages";

type ProfileAvatarClientProps = {
  /** Of another player. The own one comes from its store. */
  avatar3dConfig?: Avatar3dConfig;
  avatarClassName?: string;
  clubKit?: Avatar3dKit;
  /** The captain wears an armband. */
  isCaptain: boolean;
  /** A deleted player cannot receive messages. */
  isDeleted: boolean;
  isViewingOwnProfile: boolean;
  playerId: string;
  playerName: string;
};

export function ProfileAvatarClient({
  avatar3dConfig: otherPlayerAvatar3dConfig = DEFAULT_AVATAR_3D_CONFIG,
  avatarClassName,
  clubKit,
  isCaptain,
  isDeleted,
  isViewingOwnProfile,
  playerId,
  playerName,
}: Readonly<ProfileAvatarClientProps>) {
  const { reloadSession, userId } = usePlayerSession();
  // Without a subscription: the profile does not have to render again at each change in the editor.
  const { clearDraft, getDraft, keepDraft } = useAvatarDraftStore.getState();
  // What the player did not save before the session ended.
  const [restoredDraft, setRestoredDraft] = useState(() => (isViewingOwnProfile ? getDraft(userId) : null));
  const [isBackgroundEditorOpen, setIsBackgroundEditorOpen] = useState(false);
  const [isEditorOpen, setIsEditorOpen] = useState(restoredDraft !== null);
  const avatar3dConfig = usePlayerAvatar3dStore((state) => state.avatar3dConfig);
  const failure = usePlayerAvatar3dStore((state) => state.failure);
  const isLoaded = usePlayerAvatar3dStore((state) => state.isLoaded);
  const ownedOptionIds = usePlayerAvatar3dStore((state) => state.ownedOptionIds);
  const setAvatar3dConfig = usePlayerAvatar3dStore((state) => state.setAvatar3dConfig);
  const buyAvatar3dOption = usePlayerAvatar3dStore((state) => state.buyOption);
  const displayedAvatar3dConfig = isViewingOwnProfile ? avatar3dConfig : otherPlayerAvatar3dConfig;

  function handleCloseEditor() {
    clearDraft();
    setRestoredDraft(null);
    setIsEditorOpen(false);
  }

  function handleDraftChange(draftConfig: Avatar3dConfig) {
    if (userId) {
      keepDraft(draftConfig, userId);
    }
  }

  async function saveAvatar3dConfig(action: AvatarAction, nextConfig: Avatar3dConfig): Promise<ActionFeedback | null> {
    const avatarClient = getAvatarClient();

    if (!avatarClient) {
      setAvatar3dConfig(nextConfig);
      return null;
    }

    try {
      await avatarClient.save(nextConfig);
      return null;
    } catch (error) {
      if (isSessionRefusal(error)) {
        // `SessionGuard` asks for the login when the session really ended.
        reloadSession();
      }

      return getAvatarErrorFeedback(action, error);
    }
  }

  function renderAvatar() {
    if (!isViewingOwnProfile || isLoaded) {
      return (
        <Avatar3dViewer
          animation="idle"
          className="absolute inset-0 h-full w-full"
          clubKit={clubKit}
          config={displayedAvatar3dConfig}
          headroom={0.17}
          isCaptain={isCaptain}
          isPaused={isEditorOpen}
        />
      );
    }

    return (
      <div className="absolute inset-0 flex items-center justify-center p-6">
        {failure ? (
          <ServerFailure message={failure.message} onReload={() => getAvatarClient()?.reload()} />
        ) : (
          <p className="rounded-full bg-black/45 px-5 py-3 font-bold text-white" role="status">
            Carregando avatar...
          </p>
        )}
      </div>
    );
  }

  return (
    <>
      {isDeleted ? null : (
        <ProfileAvatarActionMenu
          isAvatarEditable={isLoaded}
          isViewingOwnProfile={isViewingOwnProfile}
          onEditBackground={() => setIsBackgroundEditorOpen(true)}
          onEditPlayer={() => setIsEditorOpen(true)}
          playerId={playerId}
          playerName={playerName}
        />
      )}

      <div className={`relative aspect-square w-full overflow-hidden ${avatarClassName ?? ""}`}>
        <Image
          alt=""
          className="object-cover"
          fill
          priority
          sizes="360px"
          src={getAvatar3dBackgroundImageUrl(displayedAvatar3dConfig)}
        />
        {renderAvatar()}
      </div>

      {isViewingOwnProfile && isEditorOpen && isLoaded ? (
        <Avatar3dEditor
          clubKit={clubKit}
          currentConfig={avatar3dConfig}
          isCaptain={isCaptain}
          onBuyOption={buyAvatar3dOption}
          onClose={handleCloseEditor}
          onDraftChange={handleDraftChange}
          onEquipped={clearDraft}
          onSave={(nextConfig) => saveAvatar3dConfig("save", nextConfig)}
          open
          ownedOptionIds={ownedOptionIds}
          restoredDraft={restoredDraft}
          showsSavedAvatars={SERVER_URL !== null}
        />
      ) : null}

      {isViewingOwnProfile && isBackgroundEditorOpen && isLoaded ? (
        <PlayerAvatarBackgroundEditor
          currentBackgroundId={avatar3dConfig.backgroundId}
          onClose={() => setIsBackgroundEditorOpen(false)}
          onSave={(backgroundId) => saveAvatar3dConfig("changeBackground", { ...avatar3dConfig, backgroundId })}
          open
        />
      ) : null}
    </>
  );
}
