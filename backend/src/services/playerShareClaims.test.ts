import assert from "node:assert/strict";
import { before, beforeEach, mock, test } from "node:test";
import { createModuleMocker } from "@/testSupport/mockModule";
import type { ShareClaimStatus } from "@/db/schema";

const mockModule = createModuleMocker(import.meta.url);
const NOW = new Date("2026-03-10T15:30:00.000Z");
const CLAIM = { id: "claim", playerId: "player" };
const REVIEW = { adminUserId: "admin", shareClaimId: CLAIM.id };
const NEVER_EXPIRES = { expiresAt: null, expiresAfterSeasonId: null };
const NOTIFICATION = { id: "notification" };
const transaction = { name: "transaction" };
const db = {
  async transaction(callback: (transaction: unknown) => Promise<unknown>) {
    const result = await callback(transaction);
    calls.push(["commit", undefined]);
    return result;
  },
};

let status: ShareClaimStatus | null;
let player: { id: string } | null;
let vipItem: { id: string } | null;
let isHandleInUse: boolean;
// What was done, in order
let calls: Array<[string, unknown]>;
let playerShareClaims: typeof import("@/services/playerShareClaims");

function record(name: string, answer: () => unknown = () => undefined) {
  return async (props: unknown) => {
    calls.push([name, props]);
    return answer();
  };
}

before(async () => {
  mockModule("../lib/drizzle.ts", { db });
  mockModule("../repositories/playerRepository.ts", {
    getPlayerIdByUserId: async () => player,
    getPlayerIdByUserIdForUpdate: record("lockPlayer", () => player),
    getPlayerVipForUpdate: record("lockPlayer", () => player),
  });
  mockModule("../repositories/playerShareClaimsRepository.ts", {
    countShareClaimsForAdmin: async () => 1,
    getCurrentShareClaim: record("read", () => (status ? { ...CLAIM, status } : null)),
    getShareClaimStatus: async () => status,
    listShareClaimsForAdmin: record("list", () => [
      { id: CLAIM.id, player: { id: "player", name: "Craque", deletedAt: NOW } },
    ]),
    reviewPendingShareClaim: record("review", () => (status === "pending" ? CLAIM : null)),
    tryCreateShareClaim: record("create", () => (isHandleInUse ? null : CLAIM)),
  });
  mockModule("../repositories/storeItemsRepository.ts", {
    getStoreItemByTypeAndDurationSeconds: record("findItem", () => vipItem),
  });
  mockModule("../repositories/playerItemsRepository.ts", {
    upsertPlayerItemQuantityIncrease: record("giveItem"),
  });
  mockModule("../repositories/playerNotificationsRepository.ts", {
    createPlayerNotification: record("notify", () => NOTIFICATION),
  });
  mockModule("../repositories/usersRepository.ts", {
    lockUserAgainstDeletion: record("lockUser"),
  });
  mockModule("../services/notification.ts", { publishPlayerNotification: record("publish") });
  mock.timers.enable({ apis: ["Date"], now: NOW });
  mock.method(console, "log", () => {});

  playerShareClaims = await import("@/services/playerShareClaims");
});

beforeEach(() => {
  status = "pending";
  player = { id: "player" };
  vipItem = { id: "vip-24h" };
  isHandleInUse = false;
  calls = [];
});

function getCallNames() {
  return calls.map(([name]) => name);
}

test("an approval gives one VIP of 24 hours that never expires, and tells the player after the commit", async () => {
  assert.deepEqual(await playerShareClaims.approveShareClaim(REVIEW), { isRepeated: false });

  assert.deepEqual(calls, [
    [
      "review",
      { db: transaction, ...REVIEW, status: "approved", rejectReason: null, reviewedAt: NOW },
    ],
    ["lockPlayer", { db: transaction, playerId: "player" }],
    ["findItem", { db: transaction, itemType: "vip", durationSeconds: 86_400 }],
    [
      "giveItem",
      {
        db: transaction,
        playerId: "player",
        itemId: "vip-24h",
        quantityToIncrease: 1,
        expiry: NEVER_EXPIRES,
      },
    ],
    [
      "notify",
      {
        db: transaction,
        playerId: "player",
        type: "vip_received",
        payload: {
          itemId: "vip-24h",
          quantity: 1,
          lots: [{ quantity: 1, expiresAt: null, expiryType: "never" }],
          vipDurationSeconds: 86_400,
          reason: "share_reward",
        },
      },
    ],
    ["commit", undefined],
    ["publish", NOTIFICATION],
  ]);
});

test("an approval that is repeated gives nothing", async () => {
  status = "approved";

  assert.deepEqual(await playerShareClaims.approveShareClaim(REVIEW), { isRepeated: true });
  assert.deepEqual(getCallNames(), ["review", "commit"]);
});

test("a claim that cannot be approved gives nothing and saves nothing", async (context) => {
  context.mock.method(console, "error", () => {});
  const cases: Array<[() => void, string]> = [
    [() => (status = null), "share_claim_not_found"],
    [() => (status = "rejected"), "share_claim_not_pending"],
    [() => (player = null), "share_claim_player_deleted"],
    [() => (vipItem = null), "share_reward_item_missing"],
  ];

  for (const [change, code] of cases) {
    status = "pending";
    player = { id: "player" };
    vipItem = { id: "vip-24h" };
    change();

    await assert.rejects(playerShareClaims.approveShareClaim(REVIEW), { code });
  }

  for (const name of ["giveItem", "notify", "commit", "publish"]) {
    assert.ok(!getCallNames().includes(name), name);
  }
});

test("only a pending claim is rejected, and nothing is given", async () => {
  await playerShareClaims.rejectShareClaim({ ...REVIEW, reason: "Perfil privado" });
  assert.deepEqual(calls, [
    [
      "review",
      { db, ...REVIEW, status: "rejected", rejectReason: "Perfil privado", reviewedAt: NOW },
    ],
  ]);

  for (const [currentStatus, code] of [
    ["approved", "share_claim_not_pending"],
    ["rejected", "share_claim_not_pending"],
    [null, "share_claim_not_found"],
  ] as const) {
    status = currentStatus;
    await assert.rejects(playerShareClaims.rejectShareClaim({ ...REVIEW, reason: "No" }), { code });
  }
});

test("a claim is created only without a pending or approved one, with the user and then the player locked", async () => {
  const createClaim = () =>
    playerShareClaims.createLoggedPlayerShareClaim({ userId: "user", instagramHandle: "craque" });

  for (status of [null, "rejected"] as const) {
    calls = [];
    assert.deepEqual(await createClaim(), { claim: CLAIM });
    assert.deepEqual(getCallNames(), ["lockUser", "lockPlayer", "read", "create", "commit"]);
  }

  isHandleInUse = true;
  await assert.rejects(createClaim(), { code: "instagram_handle_in_use" });
  status = "pending";
  await assert.rejects(createClaim(), { code: "share_claim_already_pending" });
  status = "approved";
  await assert.rejects(createClaim(), { code: "share_claim_already_approved" });
  player = null;
  await assert.rejects(createClaim(), { code: "player_not_found" });
});

test("the page of the admin says if the player was deleted", async () => {
  assert.deepEqual(await playerShareClaims.getShareClaimsPage({ page: 3, limit: 10 }), {
    claims: [{ id: CLAIM.id, player: { id: "player", name: "Craque", isDeleted: true } }],
    page: 3,
    limit: 10,
    total: 1,
  });
  assert.deepEqual(calls, [["list", { db, limit: 10, offset: 20 }]]);
});
