"use client";

import { useState, type ReactNode } from "react";

import { ClubLink } from "@/components/clubs/ClubLink";
import type { ProposalRow, SentProposal } from "@/components/market/market-view";
import { formatDateTime } from "@/components/market/market-view";
import { SendProposalForm } from "@/components/market/SendProposalForm";
import { useMarket } from "@/components/market/useMarket";
import { getRoleLossText, getSwitchClubBlockText } from "@/components/switch-club/switch-club-view";
import { ActionFeedbackBox } from "@/components/ui/ActionFeedbackBox";
import { Button } from "@/components/ui/Button";
import { ClubCrest } from "@/components/ui/ClubCrest";
import { ConfirmationModal } from "@/components/ui/ConfirmationModal";
import { InfoBox } from "@/components/ui/InfoBox";
import { ServerDataContent } from "@/components/ui/ServerDataContent";

/** The proposals of the player and, for who leads a club, the ones of the club. */
export function TransferProposals() {
  const {
    acceptProposal,
    cancelProposal,
    content,
    denyProposal,
    feedback,
    getSentProposals,
    reload,
    runningActionId,
    sendProposal,
  } = useMarket();
  const [proposalToAccept, setProposalToAccept] = useState<ProposalRow | null>(null);
  const isBusy = runningActionId !== null;

  function handleConfirmAcceptance() {
    if (proposalToAccept) {
      acceptProposal(proposalToAccept);
    }

    setProposalToAccept(null);
  }

  return (
    <div className="space-y-5">
      {feedback ? <ActionFeedbackBox feedback={feedback} /> : null}

      <ServerDataContent content={content} onReload={reload}>
        {({ player, receivedProposals, recruitment }) => {
          const { club, nextClub } = player;
          const roleLossText = getRoleLossText(club?.role ?? null);

          return (
            <>
              {club && nextClub ? (
                <InfoBox>{getSwitchClubBlockText({ currentClub: club, nextClubName: nextClub.name })}</InfoBox>
              ) : null}

              <MarketSection title="Propostas recebidas">
                {receivedProposals.length > 0 ? (
                  <ul className="space-y-3">
                    {receivedProposals.map((proposal) => (
                      <ReceivedProposalItem
                        isBusy={isBusy}
                        isRunning={runningActionId === proposal.id}
                        key={proposal.id}
                        onAccept={() => setProposalToAccept(proposal)}
                        onDeny={() => denyProposal(proposal)}
                        proposal={proposal}
                      />
                    ))}
                  </ul>
                ) : (
                  <InfoBox>Nenhum clube enviou uma proposta para você.</InfoBox>
                )}
              </MarketSection>

              {club && recruitment ? (
                <>
                  <MarketSection title="Enviar proposta">
                    <SendProposalForm
                      isBusy={isBusy}
                      onSendProposal={(proposal) => sendProposal({ ...proposal, proposerClubId: club.id })}
                      recruitment={recruitment}
                      runningActionId={runningActionId}
                    />
                  </MarketSection>

                  <SentProposalsSection
                    isBusy={isBusy}
                    onCancel={cancelProposal}
                    runningActionId={runningActionId}
                    sentProposals={getSentProposals(club.id)}
                  />
                </>
              ) : (
                <MarketSection title="Enviar proposta">
                  <InfoBox>Só o presidente e o vice-presidente de um clube podem enviar propostas.</InfoBox>
                </MarketSection>
              )}

              <ConfirmationModal
                confirmLabel="Aceitar proposta"
                message={`Tem certeza que deseja trocar de time e jogar por ${proposalToAccept?.club.name}?`}
                onCancel={() => setProposalToAccept(null)}
                onConfirm={handleConfirmAcceptance}
                open={proposalToAccept !== null}
              >
                <InfoBox>
                  As outras propostas que você recebeu serão recusadas. Se o seu clube estiver jogando, a troca só
                  vale quando a rodada terminar. {roleLossText}
                </InfoBox>
              </ConfirmationModal>
            </>
          );
        }}
      </ServerDataContent>
    </div>
  );
}

function MarketSection({ children, title }: Readonly<{ children: ReactNode; title: string }>) {
  return (
    <section className="rounded-[22px] border border-[var(--homepage-panel-divider)] bg-white/82 p-4 shadow-[0_10px_24px_rgba(73,54,20,0.08)]">
      <h2 className="mb-4 text-lg font-black text-[var(--homepage-panel-text-strong)]">{title}</h2>
      {children}
    </section>
  );
}

function ProposalItem({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 rounded-[18px] border border-[var(--homepage-panel-divider)] bg-white p-3">
      {children}
    </li>
  );
}

function ReceivedProposalItem({
  isBusy,
  isRunning,
  onAccept,
  onDeny,
  proposal,
}: Readonly<{
  isBusy: boolean;
  isRunning: boolean;
  onAccept: () => void;
  onDeny: () => void;
  proposal: ProposalRow;
}>) {
  return (
    <ProposalItem>
      <div className="flex min-w-0 items-center gap-3">
        <ClubLink clubId={proposal.club.id}>
          <ClubCrest {...proposal.club} />
        </ClubLink>
        <div className="min-w-0">
          <p className="font-black wrap-anywhere text-[var(--homepage-panel-text-strong)]">
            <ClubLink clubId={proposal.club.id}>{proposal.club.name}</ClubLink>
          </p>
          <p className="text-xs font-bold text-[var(--homepage-panel-text-muted)]">
            Recebida em {proposal.createdAtText}. Responda até {proposal.expiresAtText}.
          </p>
        </div>
      </div>

      <div className="flex gap-2">
        <Button
          aria-label={`Recusar proposta de ${proposal.club.name}`}
          className="rounded-full px-5 py-2 text-sm font-black"
          disabled={isBusy}
          onClick={onDeny}
          variant="secondary"
        >
          Recusar
        </Button>
        <Button
          aria-label={`Aceitar proposta de ${proposal.club.name}`}
          className="rounded-full px-5 py-2 text-sm font-black"
          disabled={isBusy}
          onClick={onAccept}
          variant="primary"
        >
          {isRunning ? "Enviando..." : "Aceitar"}
        </Button>
      </div>
    </ProposalItem>
  );
}

function SentProposalsSection({
  isBusy,
  onCancel,
  runningActionId,
  sentProposals,
}: Readonly<{
  isBusy: boolean;
  onCancel: (sentProposal: SentProposal) => void;
  runningActionId: string | null;
  sentProposals: SentProposal[];
}>) {
  return (
    <MarketSection title="Propostas enviadas">
      <p className="mb-4 text-sm font-semibold text-[var(--homepage-panel-text-muted)]">
        Só as que foram enviadas neste navegador nos últimos 3 dias. Uma proposta já respondida também pode
        aparecer aqui.
      </p>

      {sentProposals.length > 0 ? (
        <ul className="space-y-3">
          {sentProposals.map((sentProposal) => (
            <ProposalItem key={sentProposal.proposalId}>
              <div className="min-w-0">
                <p className="font-black wrap-anywhere text-[var(--homepage-panel-text-strong)]">
                  {sentProposal.targetPlayerName}
                </p>
                <p className="text-xs font-bold text-[var(--homepage-panel-text-muted)]">
                  <ClubLink clubId={sentProposal.targetClubId}>{sentProposal.targetClubName}</ClubLink>. Enviada em {formatDateTime(new Date(sentProposal.sentTimestamp))}.
                </p>
              </div>
              <Button
                aria-label={`Cancelar proposta para ${sentProposal.targetPlayerName}`}
                className="rounded-full px-5 py-2 text-sm font-black"
                disabled={isBusy}
                onClick={() => onCancel(sentProposal)}
                variant="secondary"
              >
                {runningActionId === sentProposal.proposalId ? "Cancelando..." : "Cancelar"}
              </Button>
            </ProposalItem>
          ))}
        </ul>
      ) : (
        <InfoBox>Nenhuma proposta para cancelar.</InfoBox>
      )}
    </MarketSection>
  );
}
