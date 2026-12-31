"use client";

import type { ReactNode } from "react";

import { PanelCard } from "@/components/layout/PanelCard";
import { PlayerProfile } from "@/components/profile/PlayerProfile";
import { PLAYER_PANEL_ID } from "@/components/profile/profile-view";
import { useOwnPlayerId, useProfile } from "@/components/profile/useProfile";
import { InfoBox } from "@/components/ui/InfoBox";
import { ServerDataContent, ServerFailure } from "@/components/ui/ServerDataContent";
import { ServerListContent } from "@/components/ui/ServerListContent";

/** The profile of the logged in player. */
export function ProfilePage() {
  const { list, reload } = useOwnPlayerId();

  return (
    <ProfilePanel>
      <ServerListContent emptyMessage="Jogador não encontrado." list={list} onReload={reload}>
        {([ownPlayerId]) => <ProfileContent isViewingOwnProfile playerId={ownPlayerId} />}
      </ServerListContent>
    </ProfilePanel>
  );
}

/** The profile of any player. Render it with the player as `key`, so that it never shows the data of another one. */
export function PublicProfilePage({ playerId }: Readonly<{ playerId: string }>) {
  const { list } = useOwnPlayerId();
  const isViewingOwnProfile = list.status === "ready" && list.items[0] === playerId;

  return (
    <ProfilePanel>
      <ProfileContent isViewingOwnProfile={isViewingOwnProfile} playerId={playerId} />
    </ProfilePanel>
  );
}

function ProfilePanel({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <div className="scroll-mt-4" id={PLAYER_PANEL_ID}>
      <PanelCard title="Perfil do jogador">
        <div className="rounded-b-[18px] border border-border bg-[linear-gradient(180deg,var(--card)_0%,var(--homepage-panel-surface-muted)_100%)] px-4 pb-4 pt-8 opacity-95 md:px-5 md:pb-5">
          {children}
        </div>
      </PanelCard>
    </div>
  );
}

function ProfileContent({
  isViewingOwnProfile,
  playerId,
}: Readonly<{ isViewingOwnProfile: boolean; playerId: string }>) {
  const { content, isOutdated, refresh, reload } = useProfile(playerId, isViewingOwnProfile);

  return (
    <>
      {isOutdated ? (
        <div className="pb-5">
          <ServerFailure message="Não foi possível atualizar o perfil." onReload={refresh} />
        </div>
      ) : null}

      <ServerDataContent content={content} onReload={reload}>
        {(profileData) =>
          profileData ? (
            <PlayerProfile
              isViewingOwnProfile={isViewingOwnProfile}
              // The avatar reads what was not saved only when it opens.
              key={isViewingOwnProfile ? "own" : "public"}
              playerId={playerId}
              profileData={profileData}
            />
          ) : (
            <InfoBox>Jogador não encontrado. Ele pode ter se aposentado.</InfoBox>
          )
        }
      </ServerDataContent>
    </>
  );
}
