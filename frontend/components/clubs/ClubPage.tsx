"use client";

import { Shield } from "lucide-react";

import { ClubCupSquadTab } from "@/components/clubs/ClubCupSquadTab";
import { ClubHeader } from "@/components/clubs/ClubHeader";
import { ClubMembersTab } from "@/components/clubs/ClubMembersTab";
import { ClubResourcesTab } from "@/components/clubs/ClubResourcesTab";
import { ClubSeasonTab } from "@/components/clubs/ClubSeasonTab";
import { CLUB_PANEL_ID, type ClubSummary } from "@/components/clubs/club-view";
import { useClub, useViewerClubRole } from "@/components/clubs/useClub";
import { PanelCard } from "@/components/layout/PanelCard";
import { SQUAD_CUP_NAME } from "@/components/rounds/rounds-view";
import { InfoBox } from "@/components/ui/InfoBox";
import { ServerDataContent } from "@/components/ui/ServerDataContent";
import { Tabs, type TabItem } from "@/components/ui/Tabs";

type ClubTab = "cup-squad" | "members" | "resources" | "season";

/** Render it with the club as `key`, so that it never shows the data of another club. */
export function ClubPage({ clubId }: Readonly<{ clubId: string }>) {
  const { content, reload } = useClub(clubId);

  return (
    <div className="scroll-mt-4" id={CLUB_PANEL_ID}>
      <PanelCard
        title={
          <span className="inline-flex items-center gap-2">
            <Shield className="h-4 w-4" />
            Clube
          </span>
        }
      >
        <main className="space-y-5 rounded-b-[18px] border border-border bg-[linear-gradient(180deg,var(--card)_0%,var(--homepage-panel-surface-soft)_100%)] px-4 pt-10 pb-4 opacity-95">
          <ServerDataContent content={content} onReload={reload}>
            {(club) => (club ? <ClubContent club={club} /> : <InfoBox>Clube não encontrado.</InfoBox>)}
          </ServerDataContent>
        </main>
      </PanelCard>
    </div>
  );
}

/** Each tab loads its own data when it is opened. */
function ClubContent({ club }: Readonly<{ club: ClubSummary }>) {
  const viewerRole = useViewerClubRole(club.id);
  const tabs: TabItem<ClubTab>[] = [
    { content: <ClubMembersTab clubId={club.id} />, label: "Elenco", value: "members" },
    { content: <ClubSeasonTab club={club} />, label: "Temporada", value: "season" },
  ];

  // The API sends the resources only to the members, who are also the only ones that can see the squad.
  if (club.resources) {
    tabs.push(
      { content: <ClubCupSquadTab clubId={club.id} />, label: SQUAD_CUP_NAME, value: "cup-squad" },
      {
        content: <ClubResourcesTab clubId={club.id} resources={club.resources} viewerRole={viewerRole} />,
        label: "Cofre",
        value: "resources",
      },
    );
  }

  return (
    <>
      <ClubHeader club={club} />
      <Tabs defaultValue="members" tabs={tabs} />
    </>
  );
}
