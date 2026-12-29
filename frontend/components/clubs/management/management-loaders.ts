import {
  isClubPlaying,
  sortMembersByName,
  toClubMovements,
  type ClubMovement,
  type ClubRolesData,
  type CupSquadData,
} from "@/components/clubs/management/management-view";
import type { LoadSeasonCompetitions } from "@/components/clubs/season-competitions";
import { SQUAD_CUP_NAME } from "@/components/rounds/rounds-view";
import {
  clubManagementApi,
  type ClubSentProposal,
  type ClubSentProposalsPage,
  type StoreItem,
} from "@/lib/club-management-api";
import { clubsApi, type ClubItem } from "@/lib/clubs-api";
import { competitionsApi } from "@/lib/competitions-api";
import type { ClubPlayer } from "@/lib/transfer-api";

export type ClubGiftsData = { items: ClubItem[]; members: ClubPlayer[] };

export type SentProposalsData = {
  loadedPagesCount: number;
  proposals: ClubSentProposal[];
  total: number;
};

export type ManagementLoaders = {
  /** `null` while the current season does not have the cup. */
  loadCupSquad: (
    clubId: string,
    loadSeasonCompetitions: LoadSeasonCompetitions,
    signal: AbortSignal,
  ) => Promise<CupSquadData | null>;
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
  async loadCupSquad(clubId, loadSeasonCompetitions, signal) {
    const seasonCompetitions = await loadSeasonCompetitions(signal);
    const squadCup = seasonCompetitions?.cups.find((cup) => cup.name === SQUAD_CUP_NAME);

    if (!squadCup) {
      return null;
    }

    const [candidates, squad, rounds] = await Promise.all([
      loadMembers(clubId, signal),
      clubsApi.getCupSquad(clubId, squadCup.id, signal),
      competitionsApi.getCupRounds(squadCup.id, signal),
    ]);

    return { candidates, cupId: squadCup.id, isLocked: isClubPlaying(rounds, clubId), squad };
  },

  async loadGifts(clubId, signal) {
    const [items, members] = await Promise.all([clubsApi.getItems(clubId, signal), loadMembers(clubId, signal)]);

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
