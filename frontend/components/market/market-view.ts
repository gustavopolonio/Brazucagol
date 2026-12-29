import type { ClubOption } from "@/components/switch-club/switch-club-view";
import type { ClubRole, ReceivedProposal, TransferPass, TransferPlayer } from "@/lib/transfer-api";

import { ApiError } from "../../lib/api-client.ts";
import { toClubOption } from "../switch-club/switch-club-view.ts";

/** The server gives three days to answer a proposal. It does not send the date to who creates the proposal. */
const PROPOSAL_DURATION_MILLISECONDS = 3 * 24 * 60 * 60 * 1000;

const CLUB_LEADER_ROLES: ClubRole[] = ["president", "vice_president"];

export type ProposalRow = {
  club: ClubOption;
  createdAtText: string;
  expiresAtText: string;
  id: string;
};

export type SentProposal = {
  proposalId: string;
  proposerClubId: string;
  sentTimestamp: number;
  /** Missing in the proposals that an older version of the app stored. */
  targetClubId?: string;
  targetClubName: string;
  targetPlayerName: string;
};

/** What only the president and the vice-president need. */
export type Recruitment = {
  clubs: ClubOption[];
  /** `null` when the club has none. */
  transferPass: TransferPass | null;
};

export type MarketData = {
  player: TransferPlayer;
  receivedProposals: ProposalRow[];
  /** `null` when the player cannot send proposals. */
  recruitment: Recruitment | null;
};

export function formatDateTime(date: Date): string {
  return date.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
}

export function toProposalRows(proposals: ReceivedProposal[]): ProposalRow[] {
  return proposals.map(({ createdAt, expiresAt, id, proposerClub }) => ({
    club: toClubOption(proposerClub),
    createdAtText: formatDateTime(new Date(createdAt)),
    expiresAtText: formatDateTime(new Date(expiresAt)),
    id,
  }));
}

export function canSendProposals(club: TransferPlayer["club"]): club is NonNullable<TransferPlayer["club"]> {
  return club !== null && CLUB_LEADER_ROLES.includes(club.role);
}

/** The ones of the club that may still be open, from the newest to the oldest. */
export function getOpenSentProposals(
  sentProposals: SentProposal[],
  proposerClubId: string,
  currentTimestamp: number,
): SentProposal[] {
  return sentProposals
    .filter((sentProposal) => sentProposal.proposerClubId === proposerClubId && !isOver(sentProposal, currentTimestamp))
    .sort((firstProposal, secondProposal) => secondProposal.sentTimestamp - firstProposal.sentTimestamp);
}

/** Also forgets the ones that are over, so that the list does not grow forever. */
export function addSentProposal(sentProposals: SentProposal[], newProposal: SentProposal): SentProposal[] {
  return [...sentProposals.filter((sentProposal) => !isOver(sentProposal, newProposal.sentTimestamp)), newProposal];
}

function isOver({ sentTimestamp }: SentProposal, currentTimestamp: number): boolean {
  return sentTimestamp + PROPOSAL_DURATION_MILLISECONDS <= currentTimestamp;
}

/** The server says that there is nothing to cancel anymore, so the proposal can leave the list. */
export function isProposalOver(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    ["Transfer proposal is already resolved.", "Transfer proposal not found."].includes(error.serverMessage ?? "")
  );
}
