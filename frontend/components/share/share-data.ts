import type { StoryProfile } from "@/components/share/share-view";
import type { ShareClaim, ShareClaimsApi } from "@/lib/share-claims-api";

export const mockStoryProfile: StoryProfile = {
  club: {
    kit: null,
    logoUrl:
      "https://upload.wikimedia.org/wikipedia/commons/thumb/6/60/SE_Palmeiras_2025_crest.png/250px-SE_Palmeiras_2025_crest.png",
    name: "Palmeiras",
    role: null,
  },
  level: { id: 39, name: "Special Dark" },
  name: "Canhotinha10",
  totalGoals: 1981,
};

let mockShareClaim: ShareClaim | null = {
  createdAt: "2026-12-30T18:00:00.000Z",
  id: "mock-share-claim-1",
  instagramHandle: "canhotinha10",
  rejectReason: "Não achamos o Story: o perfil estava fechado.",
  reviewedAt: "2026-12-30T21:00:00.000Z",
  status: "rejected",
};

/** Keeps the changes only until the page is reloaded. */
export const mockShareClaimsApi: ShareClaimsApi = {
  getShareClaim: async () => mockShareClaim,
  async sendShareClaim(instagramHandle) {
    mockShareClaim = {
      createdAt: new Date().toISOString(),
      id: "mock-share-claim-2",
      instagramHandle,
      rejectReason: null,
      reviewedAt: null,
      status: "pending",
    };
  },
};
