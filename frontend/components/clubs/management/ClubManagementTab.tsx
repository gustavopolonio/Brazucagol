"use client";

import { useState } from "react";

import { canSeeClubItems, isClubLeader, type ClubSummary } from "@/components/clubs/club-view";
import { ClubGiftsTab } from "@/components/clubs/management/ClubGiftsTab";
import { ClubMovementsTab } from "@/components/clubs/management/ClubMovementsTab";
import { ClubRolesTab } from "@/components/clubs/management/ClubRolesTab";
import { CupSquadEditorTab } from "@/components/clubs/management/CupSquadEditorTab";
import { SentProposalsTab } from "@/components/clubs/management/SentProposalsTab";
import { useManagementActions } from "@/components/clubs/management/useClubManagement";
import type { LoadSeasonCompetitions } from "@/components/clubs/season-competitions";
import { ActionFeedbackBox } from "@/components/ui/ActionFeedbackBox";
import { Tabs, type TabItem } from "@/components/ui/Tabs";

type ManagementTab = "cup-squad" | "gifts" | "movements" | "roles" | "sent-proposals";

/**
 * What the player can do in its club. The tabs that its role cannot use are hidden, but it is the server that decides.
 * Each tab loads its own data when it is opened.
 */
export function ClubManagementTab({
  clubId,
  loadSeasonCompetitions,
  refreshClub,
  resources,
  viewerRole,
}: Readonly<{
  clubId: string;
  loadSeasonCompetitions: LoadSeasonCompetitions;
  refreshClub: () => Promise<void>;
  resources: NonNullable<ClubSummary["resources"]>;
  viewerRole: string;
}>) {
  const { feedback, getTabAction } = useManagementActions(refreshClub);
  // The result of an action is hidden when the player goes to another tab.
  const [hiddenFeedback, setHiddenFeedback] = useState(feedback);
  const tabs: TabItem<ManagementTab>[] = [
    { content: <ClubRolesTab clubId={clubId} getTabAction={getTabAction} />, label: "Cargos", value: "roles" },
  ];

  if (canSeeClubItems(viewerRole)) {
    tabs.push({
      content: (
        <ClubGiftsTab
          clubCoins={resources.coins}
          clubId={clubId}
          getTabAction={getTabAction}
          refreshClub={refreshClub}
          viewerRole={viewerRole}
        />
      ),
      label: "Itens",
      value: "gifts",
    });
  }

  if (isClubLeader(viewerRole)) {
    tabs.push(
      {
        content: (
          <CupSquadEditorTab
            clubId={clubId}
            getTabAction={getTabAction}
            loadSeasonCompetitions={loadSeasonCompetitions}
          />
        ),
        label: "Escalação",
        value: "cup-squad",
      },
      { content: <SentProposalsTab clubId={clubId} />, label: "Propostas", value: "sent-proposals" },
    );
  }

  tabs.push({ content: <ClubMovementsTab clubId={clubId} />, label: "Movimentações", value: "movements" });

  return (
    <div className="space-y-4">
      {feedback && feedback !== hiddenFeedback ? <ActionFeedbackBox feedback={feedback} /> : null}
      <Tabs defaultValue="roles" onSelectedValueChange={() => setHiddenFeedback(feedback)} tabs={tabs} />
    </div>
  );
}
