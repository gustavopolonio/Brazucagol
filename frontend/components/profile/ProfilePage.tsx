"use client";

import { PanelCard } from "@/components/layout/PanelCard";
import { PlayerProfile } from "@/components/profile/PlayerProfile";
import { useProfile } from "@/components/profile/useProfile";
import { ServerListContent } from "@/components/ui/ServerListContent";

/** The profile of the logged in player. */
export function ProfilePage() {
  const { list, reload } = useProfile();

  return (
    <PanelCard title="Perfil do jogador">
      <div className="rounded-b-[18px] border border-border bg-[linear-gradient(180deg,var(--card)_0%,var(--homepage-panel-surface-muted)_100%)] px-4 pb-4 pt-8 opacity-95 md:px-5 md:pb-5">
        <ServerListContent emptyMessage="Jogador não encontrado." list={list} onReload={reload}>
          {([profileData]) => <PlayerProfile isViewingOwnProfile profileData={profileData} />}
        </ServerListContent>
      </div>
    </PanelCard>
  );
}
