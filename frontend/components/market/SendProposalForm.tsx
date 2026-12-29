"use client";

import { useCallback, useState } from "react";
import { Send } from "lucide-react";

import type { Recruitment } from "@/components/market/market-view";
import { SEND_PROPOSAL_ACTION_ID } from "@/components/market/useMarket";
import { useServerList } from "@/components/session/useServerList";
import { CLUB_ROLE_LABELS, type ClubOption } from "@/components/switch-club/switch-club-view";
import { Button } from "@/components/ui/Button";
import { ClubCrest } from "@/components/ui/ClubCrest";
import { InfoBox } from "@/components/ui/InfoBox";
import { Select } from "@/components/ui/Select";
import { ServerListContent } from "@/components/ui/ServerListContent";
import { transferApi, type ClubPlayer } from "@/lib/transfer-api";

type NewProposal = {
  targetClub: ClubOption;
  targetPlayer: ClubPlayer;
  transferPassItemId: string;
};

export function SendProposalForm({
  isBusy,
  onSendProposal,
  recruitment: { clubs, transferPass },
  runningActionId,
}: Readonly<{
  isBusy: boolean;
  onSendProposal: (proposal: NewProposal) => void;
  recruitment: Recruitment;
  runningActionId: string | null;
}>) {
  const [targetClub, setTargetClub] = useState<ClubOption | null>(null);
  const [targetPlayer, setTargetPlayer] = useState<ClubPlayer | null>(null);

  if (clubs.length === 0) {
    return <InfoBox>Nenhum outro clube disponível.</InfoBox>;
  }

  function handleClubChange(clubId: string) {
    setTargetClub(clubs.find((club) => club.id === clubId) ?? null);
    setTargetPlayer(null);
  }

  return (
    <div className="space-y-4">
      <InfoBox>
        {transferPass
          ? `O seu clube tem ${transferPass.quantity} ${transferPass.quantity === 1 ? "Passe" : "Passes"} de Transferência. Cada proposta reserva 1 passe, que volta para o clube se ela for recusada, cancelada ou se passarem 3 dias.`
          : "O seu clube não tem Passes de Transferência, então não pode enviar propostas."}
      </InfoBox>

      <Select
        aria-label="Selecionar clube do jogador"
        disabled={isBusy}
        onValueChange={handleClubChange}
        options={clubs.map((club) => ({
          label: club.name,
          leadingContent: <ClubCrest {...club} />,
          value: club.id,
        }))}
        placeholder="Escolha o clube do jogador"
        value={targetClub?.id ?? ""}
      />

      {targetClub ? (
        <ClubPlayerSelect
          clubId={targetClub.id}
          isDisabled={isBusy}
          key={targetClub.id}
          onSelectPlayer={setTargetPlayer}
          selectedPlayerId={targetPlayer?.id ?? ""}
        />
      ) : null}

      <Button
        className="gap-2 rounded-full px-5 py-3 text-sm font-black"
        disabled={isBusy || !targetClub || !targetPlayer || !transferPass}
        onClick={() => {
          if (targetClub && targetPlayer && transferPass) {
            onSendProposal({ targetClub, targetPlayer, transferPassItemId: transferPass.itemId });
          }
        }}
        variant="primary"
      >
        <Send className="h-4 w-4" strokeWidth={3} />
        {runningActionId === SEND_PROPOSAL_ACTION_ID ? "Enviando..." : "Enviar proposta"}
      </Button>
    </div>
  );
}

/** Render it with the club as `key`, so that it never shows the players of another club. */
function ClubPlayerSelect({
  clubId,
  isDisabled,
  onSelectPlayer,
  selectedPlayerId,
}: Readonly<{
  clubId: string;
  isDisabled: boolean;
  onSelectPlayer: (player: ClubPlayer | null) => void;
  selectedPlayerId: string;
}>) {
  const loadClubPlayers = useCallback((signal: AbortSignal) => transferApi.getClubPlayers(clubId, signal), [clubId]);
  const { list, reload } = useServerList(loadClubPlayers, "Não foi possível carregar os jogadores deste clube.");

  return (
    <ServerListContent emptyMessage="Este clube não tem jogadores." list={list} onReload={reload}>
      {(clubPlayers) => (
        <Select
          aria-label="Selecionar jogador"
          disabled={isDisabled}
          onValueChange={(playerId) =>
            onSelectPlayer(clubPlayers.find((clubPlayer) => clubPlayer.id === playerId) ?? null)
          }
          options={clubPlayers.map(({ id, name, role }) => ({
            description: CLUB_ROLE_LABELS[role],
            label: name,
            value: id,
          }))}
          placeholder="Escolha o jogador"
          value={selectedPlayerId}
        />
      )}
    </ServerListContent>
  );
}
