import { create } from "zustand";
import { persist } from "zustand/middleware";

import { addSentProposal, type SentProposal } from "../components/market/market-view.ts";

type SentProposalsState = {
  addProposal: (proposal: SentProposal) => void;
  removeProposal: (proposalId: string) => void;
  sentProposals: SentProposal[];
};

/**
 * The proposals that were sent in this browser, so that they can be cancelled after a reload. The API has no list
 * of the proposals that a club sent, and only tells the id of a proposal to who creates it.
 */
export const useSentProposalsStore = create<SentProposalsState>()(
  persist(
    (set) => ({
      addProposal: (proposal) =>
        set(({ sentProposals }) => ({ sentProposals: addSentProposal(sentProposals, proposal) })),
      removeProposal: (proposalId) =>
        set(({ sentProposals }) => ({
          sentProposals: sentProposals.filter((sentProposal) => sentProposal.proposalId !== proposalId),
        })),
      sentProposals: [],
    }),
    { name: "brazucagol:sent-transfer-proposals" },
  ),
);
