"use client";

import { useState } from "react";

import { ClubSection } from "@/components/clubs/ClubSection";
import type { CupSquadData } from "@/components/clubs/management/management-view";
import { RuleList } from "@/components/clubs/management/RuleList";
import {
  useCupSquadEditor,
  type GetTabAction,
  type ManagementAction,
} from "@/components/clubs/management/useClubManagement";
import { useConfirmation } from "@/components/clubs/management/useConfirmation";
import type { LoadSeasonCompetitions } from "@/components/clubs/season-competitions";
import { SquadCupContent } from "@/components/clubs/SquadCupContent";
import { CLUB_ROLE_LABELS } from "@/components/switch-club/switch-club-view";
import { Button } from "@/components/ui/Button";
import { InfoBox } from "@/components/ui/InfoBox";
import { ServerDataContent } from "@/components/ui/ServerDataContent";
import { clubManagementApi } from "@/lib/club-management-api";
import { cn } from "@/lib/cn";
import type { Cup } from "@/lib/competitions-api";

/** For the president and the vice-president. */
export function CupSquadEditorTab({
  clubId,
  getTabAction,
  loadSeasonCompetitions,
}: Readonly<{
  clubId: string;
  getTabAction: GetTabAction;
  loadSeasonCompetitions: LoadSeasonCompetitions;
}>) {
  return (
    <SquadCupContent loadSeasonCompetitions={loadSeasonCompetitions}>
      {(cup) => <CupSquadEditor clubId={clubId} cup={cup} getTabAction={getTabAction} />}
    </SquadCupContent>
  );
}

function CupSquadEditor({
  clubId,
  cup,
  getTabAction,
}: Readonly<{ clubId: string; cup: Cup; getTabAction: GetTabAction }>) {
  const { content, refresh, reload } = useCupSquadEditor(clubId, cup.id);
  const managementAction = getTabAction(refresh);

  return (
    <ClubSection title={`Escalação da ${cup.name}`}>
      <ServerDataContent content={content} onReload={reload}>
        {(data) => (
          <SquadForm
            clubId={clubId}
            cup={cup}
            data={data}
            // The choice of the player starts again only when the saved squad is another one.
            key={data.squad.players.map(({ id }) => id).join()}
            managementAction={managementAction}
          />
        )}
      </ServerDataContent>
    </ClubSection>
  );
}

function SquadForm({
  clubId,
  cup,
  data: { candidates, isLocked, squad },
  managementAction: { isBusy, runAction, runningActionId },
}: Readonly<{ clubId: string; cup: Cup; data: CupSquadData; managementAction: ManagementAction }>) {
  const { askConfirmation, confirmationModal } = useConfirmation();
  const [chosenPlayerIds, setChosenPlayerIds] = useState(() => squad.players.map(({ id }) => id));
  // Without who left the club, because the server refuses a squad with one of them.
  const squadPlayerIds = candidates.map(({ id }) => id).filter((id) => chosenPlayerIds.includes(id));
  const isFull = squadPlayerIds.length >= squad.maxPlayers;
  const isUnchanged =
    squadPlayerIds.length === squad.players.length && squad.players.every(({ id }) => squadPlayerIds.includes(id));

  function handlePlayerToggle(playerId: string) {
    setChosenPlayerIds(
      squadPlayerIds.includes(playerId)
        ? squadPlayerIds.filter((squadPlayerId) => squadPlayerId !== playerId)
        : [...squadPlayerIds, playerId],
    );
  }

  function saveSquad() {
    runAction({
      action: "setCupSquad",
      send: () => clubManagementApi.setCupSquad(clubId, cup.id, squadPlayerIds),
      successText: "Escalação salva!",
    });
  }

  function handleSave() {
    if (squadPlayerIds.length > 0) {
      saveSquad();
      return;
    }

    askConfirmation({
      confirmLabel: "Salvar sem ninguém",
      consequence: `Sem ninguém escalado, nenhum gol soma ao placar do clube na ${cup.name}.`,
      message: "Tem certeza que deseja tirar todos os jogadores da escalação?",
      onConfirm: saveSquad,
    });
  }

  return (
    <>
      <RuleList
        rules={[
          `O clube pode escalar até ${squad.maxPlayers} jogadores.`,
          `Na ${cup.name}, só os gols de quem está escalado somam ao placar do clube. O gol dos outros conta só para o próprio jogador.`,
          "Sem ninguém escalado, nenhum gol soma ao placar do clube.",
          `A escalação não pode mudar enquanto o clube joga pela ${cup.name}.`,
        ]}
      />

      {isLocked ? (
        <InfoBox className="mb-4">
          O clube está jogando pela {cup.name} agora. A escalação pode mudar quando a partida terminar.
        </InfoBox>
      ) : null}

      <fieldset disabled={isBusy || isLocked}>
        <legend className="mb-2 font-black text-[var(--homepage-panel-text-strong)]">
          Escalados: {squadPlayerIds.length} de {squad.maxPlayers}
        </legend>
        <ul className="grid max-h-[420px] gap-2 overflow-y-auto sm:grid-cols-2">
          {candidates.map(({ id, name, role }) => {
            const isChosen = squadPlayerIds.includes(id);
            const isUnavailable = isBusy || isLocked || (isFull && !isChosen);

            return (
              <li key={id}>
                <label
                  className={cn(
                    "flex items-center gap-3 rounded-[14px] border bg-white px-3 py-2",
                    isChosen ? "border-[var(--homepage-highlight-border)]" : "border-[var(--homepage-panel-divider)]",
                    isUnavailable ? "opacity-60" : "cursor-pointer",
                  )}
                >
                  <input
                    checked={isChosen}
                    className="h-5 w-5 shrink-0"
                    disabled={isUnavailable}
                    onChange={() => handlePlayerToggle(id)}
                    type="checkbox"
                  />
                  <span className="min-w-0">
                    <span className="block font-black wrap-anywhere text-[var(--homepage-panel-text-strong)]">
                      {name}
                    </span>
                    <span className="text-xs font-bold text-[var(--homepage-panel-text-muted)]">
                      {CLUB_ROLE_LABELS[role]}
                    </span>
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
      </fieldset>

      <Button
        className="mt-4 rounded-full px-5 py-3 text-sm font-black"
        disabled={isBusy || isLocked || isUnchanged}
        onClick={handleSave}
        variant="primary"
      >
        {runningActionId === "setCupSquad" ? "Salvando..." : "Salvar escalação"}
      </Button>
      {confirmationModal}
    </>
  );
}
