import assert from "node:assert/strict";
import { before, beforeEach, mock, test } from "node:test";
import { getDeletedPlayerInstagramHandle } from "@/config/deletedPlayer";
import { createModuleMocker } from "@/testSupport/mockModule";
import type { ShareClaimStatus } from "@/db/schema";

const mockModule = createModuleMocker(import.meta.url);
const NOW = new Date("2026-03-10T15:30:00.000Z");
const PLAYER_ID = "3f2b8c1e-5d47-4a90-9b6e-1c2d3e4f5a6b";
const transaction = { name: "transaction" };

let claimStatus: ShareClaimStatus | null;
let player: { id: string } | null;
// What was done, in order
let calls: Array<[string, unknown]>;
let accountDeletion: typeof import("@/services/accountDeletion");

function record(name: string, answer: () => unknown = () => undefined) {
  return async (props: unknown) => {
    calls.push([name, props]);
    return answer();
  };
}

before(async () => {
  mockModule("../lib/drizzle.ts", {
    db: { transaction: (callback: (client: unknown) => unknown) => callback(transaction) },
  });
  mockModule("../repositories/clubMembersRepository.ts", {
    getPlayerActiveClubMembershipForUpdate: async () => null,
    markPlayerLeftClub: async () => {},
  });
  mockModule("../repositories/leaderboardRepository.ts", {
    deleteCachedLeaderboardsWithPlayer: async () => {},
  });
  mockModule("../repositories/playerRepository.ts", {
    anonymizePlayerByUserId: record("anonymizePlayer", () => player),
    getPlayerIdByUserId: async () => player,
  });
  mockModule("../repositories/playerSavedAvatarsRepository.ts", {
    deletePlayerSavedAvatars: async () => {},
  });
  mockModule("../repositories/playerShareClaimsRepository.ts", {
    getCurrentShareClaim: async () => (claimStatus ? { id: "claim", status: claimStatus } : null),
    replaceShareClaimsInstagramHandle: record("replaceHandle"),
    reviewPendingShareClaim: record("review"),
  });
  mockModule("../repositories/usersRepository.ts", {
    anonymizeUser: record("anonymizeUser", () => true),
    deleteUserLogins: async () => {},
  });
  mockModule("../services/gameplayPresenceStore.ts", { clearGameplayPresence: async () => {} });
  mockModule("../sockets/emitter.ts", { disconnectPlayerSockets: () => {} });
  mock.timers.enable({ apis: ["Date"], now: NOW });

  accountDeletion = await import("@/services/accountDeletion");
});

beforeEach(() => {
  claimStatus = "pending";
  player = { id: PLAYER_ID };
  calls = [];
});

async function deleteAccount() {
  assert.equal(await accountDeletion.deleteAccount({ userId: "user" }), true);

  return calls.map(([name]) => name);
}

test("a pending claim is rejected without an admin, and loses the Instagram account", async () => {
  await deleteAccount();

  assert.deepEqual(calls.slice(1, 3), [
    [
      "review",
      {
        db: transaction,
        shareClaimId: "claim",
        adminUserId: null,
        status: "rejected",
        rejectReason: "account deleted",
        reviewedAt: NOW,
      },
    ],
    [
      "replaceHandle",
      {
        db: transaction,
        playerId: PLAYER_ID,
        instagramHandle: getDeletedPlayerInstagramHandle(PLAYER_ID),
      },
    ],
  ]);
});

test("the claims are changed after the user is locked and before the player is", async () => {
  assert.deepEqual(await deleteAccount(), [
    "anonymizeUser",
    "review",
    "replaceHandle",
    "anonymizePlayer",
  ]);
});

test("a claim that was already reviewed only loses the Instagram account", async () => {
  for (claimStatus of ["approved", "rejected"] as const) {
    calls = [];
    assert.deepEqual(await deleteAccount(), ["anonymizeUser", "replaceHandle", "anonymizePlayer"]);
  }
});

test("an account without a claim or without a player is deleted too", async () => {
  claimStatus = null;
  assert.deepEqual(await deleteAccount(), ["anonymizeUser", "anonymizePlayer"]);

  calls = [];
  player = null;
  assert.deepEqual(await deleteAccount(), ["anonymizeUser"]);
});
