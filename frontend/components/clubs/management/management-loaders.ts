import {
  isClubPlaying,
  sortMembersByName,
  toClubMovements,
  type ClubMovement,
  type ClubRolesData,
  type CupSquadData,
} from "@/components/clubs/management/management-view";
import {
  clubManagementApi,
  type ClubSentProposal,
  type ClubSentProposalsPage,
  type StoreItem,
} from "@/lib/club-management-api";
import { clubsApi } from "@/lib/clubs-api";
import { competitionsApi } from "@/lib/competitions-api";
import type { PlayerItem } from "@/lib/inventory-api";
import type { ClubPlayer } from "@/lib/transfer-api";

export type ClubGiftsData = {
  /** Without the ones that expired, which cannot be given. */
  items: PlayerItem[];
  members: ClubPlayer[];
};

export type SentProposalsData = {
  loadedPagesCount: number;
  proposals: ClubSentProposal[];
  total: number;
};

export type ManagementLoaders = {
  loadCupSquad: (clubId: string, cupId: string, signal: AbortSignal) => Promise<CupSquadData>;
  loadGifts: (clubId: string, signal: AbortSignal) => Promise<ClubGiftsData>;
  loadMovements: (clubId: string, signal: AbortSignal) => Promise<ClubMovement[]>;
  loadRoles: (clubId: string, signal: AbortSignal) => Promise<ClubRolesData>;
  loadSentProposals: (clubId: string, pagesCount: number, signal: AbortSignal) => Promise<SentProposalsData>;
  loadStoreItems: (signal: AbortSignal) => Promise<StoreItem[]>;
};

export const PROPOSALS_PER_PAGE = 20;

async function loadMembers(clubId: string, signal: AbortSignal): Promise<ClubPlayer[]> {
  return sortMembersByName(await clubsApi.getMembers(clubId, signal));
}

export const serverManagementLoaders: ManagementLoaders = {
  async loadCupSquad(clubId, cupId, signal) {
    const [candidates, squad, rounds] = await Promise.all([
      loadMembers(clubId, signal),
      clubsApi.getCupSquad(clubId, cupId, signal),
      competitionsApi.getCupRounds(cupId, signal),
    ]);

    return { candidates, isLocked: isClubPlaying(rounds, clubId), squad };
  },

  async loadGifts(clubId, signal) {
    const [{ items }, members] = await Promise.all([clubsApi.getItems(clubId, signal), loadMembers(clubId, signal)]);

    return { items, members };
  },

  async loadMovements(clubId, signal) {
    const [itemTransfers, purchases] = await Promise.all([
      clubManagementApi.getItemTransfers(clubId, signal),
      clubManagementApi.getPurchases(clubId, signal),
    ]);

    return toClubMovements(itemTransfers, purchases);
  },

  // The role comes with the members and not from the profile of the app, which is loaded later than an action.
  async loadRoles(clubId, signal) {
    const [members, viewer] = await Promise.all([
      loadMembers(clubId, signal),
      clubManagementApi.getViewer(clubId, signal),
    ]);

    return { members, viewer };
  },

  async loadSentProposals(clubId, pagesCount, signal) {
    const pages: ClubSentProposalsPage[] = await Promise.all(
      Array.from({ length: pagesCount }, (_, pageIndex) =>
        clubManagementApi.getSentProposals(clubId, { limit: PROPOSALS_PER_PAGE, page: pageIndex + 1 }, signal),
      ),
    );
    // A proposal sent between two requests moves another one to the next page.
    const proposals = new Map(pages.flatMap((page) => page.proposals).map((proposal) => [proposal.id, proposal]));

    return {
      loadedPagesCount: pagesCount,
      proposals: [...proposals.values()],
      total: pages[0].total,
    };
  },

  loadStoreItems: (signal) => clubManagementApi.getStoreItems(signal),
};
