import assert from "node:assert/strict";
import { test } from "node:test";

import { ApiError, createApiClient } from "./api-client.ts";
import { createClubManagementApi } from "./club-management-api.ts";

const PLAYER = {
  club: { id: "club-id", logoUrl: null, name: "Aurora", role: "director" },
  id: "player-id",
  isVipActive: true,
  name: "Craque",
  nextClub: null,
};
const STORE_ITEM = {
  coinPriceCents: 35_000,
  durationSeconds: null,
  id: "pass-id",
  name: "Passe de transferência",
  pricingType: "coins_and_real_money",
  realMoneyPriceCents: 499,
  type: "transfer_pass",
};
const ITEM_TRANSFER = {
  createdAt: "2026-12-20T12:00:00.000Z",
  id: "transfer-id",
  name: "VIP - 1 dia",
  playerName: "Craque",
  quantity: 2,
  reason: "Artilheiro",
};
const PURCHASE = {
  id: "purchase-id",
  name: "Passe de transferência",
  paymentMethod: "coins",
  purchasedAt: "2026-12-20T12:00:00.000Z",
  quantity: 1,
  unitPrice: 35_000,
};
const PROPOSAL = {
  createdAt: "2026-12-20T12:00:00.000Z",
  expiresAt: "2026-12-23T12:00:00.000Z",
  id: "proposal-id",
  status: "pending",
  targetPlayer: { id: "target-id", name: "Matador" },
};

function createTestApi(responseBody: unknown, status = 200) {
  const requests: { body: unknown; method: string; path: string }[] = [];
  const clubManagementApi = createClubManagementApi(createApiClient({
    baseUrl: "http://api.test",
    fetchImplementation: async (input, init) => {
      requests.push({
        body: typeof init?.body === "string" ? JSON.parse(init.body) : undefined,
        method: init?.method ?? "",
        path: String(input).replace("http://api.test", ""),
      });
      return Response.json(responseBody, { status });
    },
  }));

  return { clubManagementApi, requests };
}

test("reads what the player is in the club", async () => {
  const { clubManagementApi, requests } = createTestApi(PLAYER);
  const viewer = { hasScheduledTransfer: false, id: "player-id", isVipActive: true, role: "director" };

  assert.deepEqual(await clubManagementApi.getViewer("club-id"), viewer);
  assert.deepEqual(await clubManagementApi.getViewer("other-club-id"), { ...viewer, role: null });
  assert.deepEqual(requests[0], { body: undefined, method: "GET", path: "/players/me" });

  const leavingPlayer = { ...PLAYER, nextClub: { id: "next-club-id", logoUrl: null, name: "Porto" } };
  assert.equal((await createTestApi(leavingPlayer).clubManagementApi.getViewer("club-id")).hasScheduledTransfer, true);
  assert.equal((await createTestApi({ ...PLAYER, club: null }).clubManagementApi.getViewer("club-id")).role, null);
});

test("rejects a player that it cannot read", async () => {
  const unreadablePlayers = [
    null,
    {},
    { ...PLAYER, id: 1 },
    { ...PLAYER, isVipActive: undefined },
    { ...PLAYER, nextClub: undefined },
    { ...PLAYER, club: undefined },
    { ...PLAYER, club: { ...PLAYER.club, role: "owner" } },
  ];

  for (const unreadablePlayer of unreadablePlayers) {
    await assert.rejects(createTestApi(unreadablePlayer).clubManagementApi.getViewer("club-id"));
  }
});

test("reads the store with the prices in coins of the server", async () => {
  const vip = { ...STORE_ITEM, coinPriceCents: null, id: "vip-id", name: "VIP - 1 dia", type: "vip" };
  const { clubManagementApi, requests } = createTestApi({
    items: [STORE_ITEM, vip, { ...STORE_ITEM, coinPriceCents: "35000" }, null],
  });

  assert.deepEqual(await clubManagementApi.getStoreItems(), [
    { coinPrice: 35_000, id: "pass-id", name: "Passe de transferência", type: "transfer_pass" },
    { coinPrice: null, id: "vip-id", name: "VIP - 1 dia", type: "vip" },
  ]);
  assert.equal(requests[0].path, "/store/items");
});

test("reads the movements, and leaves out the ones that it cannot read", async () => {
  const transfers = createTestApi({
    transfers: [ITEM_TRANSFER, { ...ITEM_TRANSFER, createdAt: "ontem" }, { ...ITEM_TRANSFER, reason: null }],
  });
  assert.deepEqual(await transfers.clubManagementApi.getItemTransfers("club-id"), [ITEM_TRANSFER]);
  assert.equal(transfers.requests[0].path, "/clubs/club-id/item-transfers");

  const purchases = createTestApi({
    purchases: [PURCHASE, { ...PURCHASE, paymentMethod: "gold" }, { ...PURCHASE, unitPrice: 1.5 }],
  });
  assert.deepEqual(await purchases.clubManagementApi.getPurchases("club-id"), [PURCHASE]);
  assert.equal(purchases.requests[0].path, "/clubs/club-id/purchases");

  await assert.rejects(createTestApi({}).clubManagementApi.getItemTransfers("club-id"));
  await assert.rejects(createTestApi({ purchases: [null] }).clubManagementApi.getPurchases("club-id"));
});

test("reads one page of the proposals", async () => {
  const { clubManagementApi, requests } = createTestApi({
    limit: 20,
    page: 2,
    proposals: [PROPOSAL, { ...PROPOSAL, status: "lost" }, { ...PROPOSAL, targetPlayer: null }],
    total: 23,
  });

  assert.deepEqual(await clubManagementApi.getSentProposals("club-id", { limit: 20, page: 2 }), {
    proposals: [PROPOSAL],
    total: 23,
  });
  assert.equal(requests[0].path, "/clubs/club-id/transfer-proposals?limit=20&page=2");

  const withoutTotal = createTestApi({ proposals: [PROPOSAL] }).clubManagementApi;
  await assert.rejects(withoutTotal.getSentProposals("club-id", { limit: 20, page: 1 }));
});

test("sends each action to its endpoint", async () => {
  const { clubManagementApi, requests } = createTestApi({ changed: true });
  const gift = { itemId: "vip-id", quantity: 2, reason: "Artilheiro", targetPlayerId: "target-id" };

  await clubManagementApi.assignRole("club-id", "target-id", "captain");
  await clubManagementApi.removeRole("club-id", "target-id");
  await clubManagementApi.removeOwnRole("club-id");
  await clubManagementApi.claimPresidency("club-id");
  await clubManagementApi.resignPresidency("club-id");
  await clubManagementApi.giveItem("club-id", gift);
  await clubManagementApi.buyItem("club-id", "pass-id", 3);
  await clubManagementApi.setCupSquad("club-id", "cup-id", ["player-id", "target-id"]);

  assert.deepEqual(requests, [
    {
      body: { roleToAssign: "captain", targetPlayerId: "target-id" },
      method: "POST",
      path: "/clubs/club-id/roles/assign",
    },
    { body: { targetPlayerId: "target-id" }, method: "POST", path: "/clubs/club-id/roles/remove" },
    { body: undefined, method: "POST", path: "/clubs/club-id/roles/self-remove" },
    { body: undefined, method: "POST", path: "/clubs/club-id/presidency/claim" },
    { body: undefined, method: "POST", path: "/clubs/club-id/presidency/resign" },
    { body: gift, method: "POST", path: "/clubs/club-id/items/give" },
    { body: { quantity: 3, storeItemId: "pass-id" }, method: "POST", path: "/clubs/club-id/items/purchase" },
    { body: { playerIds: ["player-id", "target-id"] }, method: "PUT", path: "/clubs/club-id/cups/cup-id/squad" },
  ]);
});

test("a refused action is an error with the message of the server", async () => {
  const { clubManagementApi } = createTestApi({ error: "Club already has a president." }, 400);

  await assert.rejects(
    clubManagementApi.claimPresidency("club-id"),
    (error) => error instanceof ApiError && error.serverMessage === "Club already has a president.",
  );
});
