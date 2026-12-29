"use client";

import { useState } from "react";

import {
  canSendProposals,
  getOpenSentProposals,
  isProposalOver,
  toProposalRows,
  type MarketData,
  type ProposalRow,
  type SentProposal,
} from "@/components/market/market-view";
import { useServerAction } from "@/components/session/useServerAction";
import { useServerData } from "@/components/session/useServerData";
import { toClubOption, type ClubOption } from "@/components/switch-club/switch-club-view";
import { getGameplayClient } from "@/lib/gameplay";
import { getPlayerProfileClient } from "@/lib/player-profile";
import { transferApi, type ClubPlayer } from "@/lib/transfer-api";
import { getTransferErrorFeedback, getTransferredFeedback } from "@/lib/transfer-messages";
import { useSentProposalsStore } from "@/stores/sentProposalsStore";

export const SEND_PROPOSAL_ACTION_ID = "send-proposal";

type SendProposalOptions = {
  proposerClubId: string;
  targetClub: ClubOption;
  targetPlayer: ClubPlayer;
  transferPassItemId: string;
};

/** One request that fails is an error of the whole screen, so that an expired session is loaded again only once. */
async function loadMarketData(signal: AbortSignal): Promise<MarketData> {
  const [player, receivedProposals] = await Promise.all([
    transferApi.getPlayer(signal),
    transferApi.getReceivedProposals(signal),
  ]);

  if (!canSendProposals(player.club)) {
    return { player, receivedProposals: toProposalRows(receivedProposals), recruitment: null };
  }

  const [clubs, transferPass] = await Promise.all([
    transferApi.getTransferMarketClubs(signal),
    transferApi.getClubTransferPass(player.club.id, signal),
  ]);

  return {
    player,
    receivedProposals: toProposalRows(receivedProposals),
    recruitment: { clubs: clubs.map(toClubOption), transferPass },
  };
}

/** Only with real data. */
export function useMarket() {
  const { content, refresh, reload } = useServerData(loadMarketData, "Não foi possível carregar o mercado.");
  const { feedback, run, runningActionId } = useServerAction(refresh);
  const { addProposal, removeProposal, sentProposals } = useSentProposalsStore();
  const [openedTimestamp] = useState(() => Date.now());

  return {
    acceptProposal: ({ club, id }: ProposalRow) =>
      run(id, () =>
        transferApi.acceptProposal(id).then(
          (takesEffectNextRound) => {
            getGameplayClient()?.refreshCurrentMatch();
            // The header shows the club.
            getPlayerProfileClient()?.refresh();
            return getTransferredFeedback(club.name, takesEffectNextRound);
          },
          (error: unknown) => getTransferErrorFeedback("accept", error),
        ),
      ),
    cancelProposal: ({ proposalId, targetPlayerName }: SentProposal) =>
      run(proposalId, () =>
        transferApi.cancelProposal(proposalId).then(
          () => {
            removeProposal(proposalId);
            return {
              text: `Proposta para ${targetPlayerName} cancelada. O passe voltou para o clube.`,
              tone: "success",
            };
          },
          (error: unknown) => {
            if (isProposalOver(error)) {
              removeProposal(proposalId);
            }

            return getTransferErrorFeedback("cancel", error);
          },
        ),
      ),
    content,
    denyProposal: ({ club, id }: ProposalRow) =>
      run(id, () =>
        transferApi.denyProposal(id).then(
          () => ({ text: `Proposta de ${club.name} recusada.`, tone: "success" }),
          (error: unknown) => getTransferErrorFeedback("deny", error),
        ),
      ),
    feedback,
    getSentProposals: (proposerClubId: string) =>
      getOpenSentProposals(sentProposals, proposerClubId, openedTimestamp),
    reload,
    runningActionId,
    sendProposal: ({ proposerClubId, targetClub, targetPlayer, transferPassItemId }: SendProposalOptions) =>
      run(SEND_PROPOSAL_ACTION_ID, () =>
        transferApi.createProposal(targetPlayer.id, transferPassItemId).then(
          (proposalId) => {
            if (proposalId) {
              addProposal({
                proposalId,
                proposerClubId,
                sentTimestamp: Date.now(),
                targetClubId: targetClub.id,
                targetClubName: targetClub.name,
                targetPlayerName: targetPlayer.name,
              });
            }

            return { text: `Proposta enviada para ${targetPlayer.name}!`, tone: "success" };
          },
          (error: unknown) => getTransferErrorFeedback("create", error),
        ),
      ),
  };
}
