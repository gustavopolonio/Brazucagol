"use client";

import { Shield } from "lucide-react";
import { useState } from "react";

import { ClubCupSquadTab } from "@/components/clubs/ClubCupSquadTab";
import { ClubHeader } from "@/components/clubs/ClubHeader";
import { ClubMembersTab } from "@/components/clubs/ClubMembersTab";
import { ClubResourcesTab } from "@/components/clubs/ClubResourcesTab";
import { ClubSeasonTab } from "@/components/clubs/ClubSeasonTab";
import { CLUB_PANEL_ID, type ClubSummary } from "@/components/clubs/club-view";
import { ClubManagementTab } from "@/components/clubs/management/ClubManagementTab";
import { createSeasonCompetitionsLoader } from "@/components/clubs/season-competitions";
import { useClub, useSquadCups, useViewerClubRole } from "@/components/clubs/useClub";
import { PanelCard } from "@/components/layout/PanelCard";
import { InfoBox } from "@/components/ui/InfoBox";
import { ServerDataContent } from "@/components/ui/ServerDataContent";
import { ServerListContent } from "@/components/ui/ServerListContent";
import { Tabs, type TabItem } from "@/components/ui/Tabs";
import { competitionsApi } from "@/lib/competitions-api";

type ClubTab = "cup-squad" | "management" | "members" | "resources" | "season";

/** Render it with the club as `key`, so that it never shows the data of another club. */
export function ClubPage({ clubId }: Readonly<{ clubId: string }>) {
  const { content, refresh, reload } = useClub(clubId);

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
            {(club) =>
              club ? <ClubContent club={club} refreshClub={refresh} /> : <InfoBox>Clube não encontrado.</InfoBox>
            }
          </ServerDataContent>
        </main>
      </PanelCard>
    </div>
  );
}

/** Each tab loads its own data when it is opened. */
function ClubContent({ club, refreshClub }: Readonly<{ club: ClubSummary; refreshClub: () => Promise<void> }>) {
  const viewerRole = useViewerClubRole(club.id);
  const [loadSeasonCompetitions] = useState(() => createSeasonCompetitionsLoader(competitionsApi));
  const { list: squadCups } = useSquadCups(loadSeasonCompetitions);
  // The API sends the resources only to the members, who are also the only ones that can see the squad.
  const { resources } = club;
  const tabs: TabItem<ClubTab>[] = [
    { content: <ClubMembersTab clubId={club.id} />, label: "Elenco", value: "members" },
    {
      content: <ClubSeasonTab club={club} loadSeasonCompetitions={loadSeasonCompetitions} />,
      label: "Temporada",
      value: "season",
    },
    {
      content: resources ? (
        <ClubCupSquadTab clubId={club.id} loadSeasonCompetitions={loadSeasonCompetitions} />
      ) : (
        <InfoBox>Só os jogadores do clube podem ver a escalação da copa.</InfoBox>
      ),
      // The name of the cup, unless there is none, or more than one, or it is not loaded yet.
      label: squadCups.status === "ready" && squadCups.items.length === 1 ? squadCups.items[0].name : "Escalação",
      value: "cup-squad",
    },
    {
      content: resources ? (
        <ClubResourcesTab clubId={club.id} refreshClub={refreshClub} resources={resources} viewerRole={viewerRole} />
      ) : (
        <InfoBox>Só os jogadores do clube podem ver o cofre: as moedas, os VIPs e os itens.</InfoBox>
      ),
      label: "Cofre",
      value: "resources",
    },
  ];

  if (resources) {
    tabs.push({
      content: (
        <ServerListContent emptyMessage="" list={viewerRole.list} onReload={viewerRole.reload}>
          {([role]) =>
            role ? (
              <ClubManagementTab
                clubId={club.id}
                loadSeasonCompetitions={loadSeasonCompetitions}
                refreshClub={refreshClub}
                resources={resources}
                viewerRole={role}
              />
            ) : (
              <InfoBox>Só os jogadores do clube podem ver a gestão.</InfoBox>
            )
          }
        </ServerListContent>
      ),
      label: "Gestão",
      value: "management",
    });
  }

  return (
    <>
      <ClubHeader club={club} />
      <Tabs defaultValue="members" tabs={tabs} />
    </>
  );
}
