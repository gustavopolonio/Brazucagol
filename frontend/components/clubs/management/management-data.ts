import { mockClubCupSquad, mockClubItems, mockClubMembers } from "@/components/clubs/clubs-data";
import type { ManagementLoaders } from "@/components/clubs/management/management-loaders";
import { sortMembersByName, toClubMovements } from "@/components/clubs/management/management-view";

const MOCK_DAY_MILLISECONDS = 24 * 60 * 60 * 1000;

function getMockDate(daysFromNow: number): string {
  return new Date(Date.now() + daysFromNow * MOCK_DAY_MILLISECONDS).toISOString();
}

const mockMembers = sortMembersByName(mockClubMembers);

/** The player of the mock data is the president. */
export const mockManagementLoaders: ManagementLoaders = {
  loadCupSquad: async () => ({ candidates: mockMembers, cupId: "cup", isLocked: false, squad: mockClubCupSquad }),
  loadGifts: async () => ({ items: mockClubItems, members: mockMembers }),
  loadMovements: async () =>
    toClubMovements(
      [
        {
          createdAt: getMockDate(-1),
          id: "gift",
          name: "VIP 7 dias",
          playerName: mockClubMembers[1].name,
          quantity: 1,
          reason: "Artilheiro da rodada",
        },
      ],
      [
        {
          id: "purchase",
          name: "Passe de Transferência",
          paymentMethod: "coins",
          purchasedAt: getMockDate(-3),
          quantity: 2,
          unitPrice: 35_000,
        },
      ],
    ),
  loadRoles: async () => ({
    members: mockMembers,
    viewer: { hasScheduledTransfer: false, id: mockClubMembers[0].id, isVipActive: true, role: "president" },
  }),
  loadSentProposals: async () => ({
    loadedPagesCount: 1,
    proposals: [
      {
        createdAt: getMockDate(-1),
        expiresAt: getMockDate(2),
        id: "open-proposal",
        status: "pending",
        targetPlayer: { id: "target-player", name: "Matador99" },
      },
      {
        createdAt: getMockDate(-6),
        expiresAt: getMockDate(-3),
        id: "denied-proposal",
        status: "denied",
        targetPlayer: { id: "other-target-player", name: "Paredão" },
      },
    ],
    total: 2,
  }),
  loadStoreItems: async () => [
    { coinPrice: 35_000, id: "transfer-pass", name: "Passe de Transferência", type: "transfer_pass" },
  ],
};
