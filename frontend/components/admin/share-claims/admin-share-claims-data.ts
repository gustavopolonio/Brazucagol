import type { AdminShareClaim, AdminShareClaimsApi } from "@/lib/admin-share-claims-api";

function createMockClaim(
  id: string,
  createdAt: string,
  instagramHandle: string,
  player: AdminShareClaim["player"],
): AdminShareClaim {
  return { createdAt, id, instagramHandle, player, rejectReason: null, reviewedAt: null, status: "pending" };
}

let mockClaims: AdminShareClaim[] = [
  createMockClaim("mock-share-claim-1", "2026-12-30T12:10:00.000Z", "canhotinha10", {
    id: "canhotinha10",
    isDeleted: false,
    name: "Canhotinha10",
  }),
  createMockClaim("mock-share-claim-2", "2026-12-30T19:45:00.000Z", "zagueirao.oficial", {
    id: "zagueirao",
    isDeleted: false,
    name: "Zagueirão",
  }),
  createMockClaim("mock-share-claim-3", "2026-12-31T01:20:00.000Z", "del-3qk9z", {
    id: "craque-antigo",
    isDeleted: true,
    name: "Jogador aposentado",
  }),
];

function removeMockClaim(shareClaimId: string): void {
  mockClaims = mockClaims.filter(({ id }) => id !== shareClaimId);
}

/** Keeps the changes only until the page is reloaded. */
export const mockAdminShareClaimsApi: AdminShareClaimsApi = {
  async approveShareClaim(shareClaimId) {
    removeMockClaim(shareClaimId);

    return { isRepeated: false };
  },
  getPendingShareClaims: async (count) => ({ hasMore: mockClaims.length > count, items: mockClaims.slice(0, count) }),
  rejectShareClaim: async (shareClaimId) => removeMockClaim(shareClaimId),
};
