import assert from "node:assert/strict";
import { test } from "node:test";

import { ApiError, createApiClient } from "./api-client.ts";
import { createTransferApi } from "./transfer-api.ts";

const CLUB = { id: "club-id", logoUrl: "https://crests.test/club.png", name: "Aurora Paulista" };
const LISTED_CLUB = { ...CLUB, division: null, region: "SP" };
const CLUB_PLAYER = { avatar: null, id: "player-id", levelIconUrl: "level-1", name: "Canhotinha10", role: "captain" };
const PROPOSAL = {
  createdAt: "2026-12-29T10:00:00.000Z",
  expiresAt: "2027-01-01T10:00:00.000Z",
  id: "proposal-id",
  proposerClub: CLUB,
};
const VIP_ITEM = { durationSeconds: 86_400, id: "vip-id", name: "VIP", quantity: 5, type: "vip" };
const TRANSFER_PASS_ITEM = { durationSeconds: null, id: "pass-id", name: "Passe", quantity: 2, type: "transfer_pass" };
const PLAYER = { club: { ...CLUB, role: "president" }, items: [VIP_ITEM, TRANSFER_PASS_ITEM], nextClub: null };

/** Answers the requests with these bodies, and repeats the last one. */
function createTestApi(responseBodies: unknown[], status = 200) {
  const requests: { body: unknown; method: string | undefined; path: string }[] = [];
  const transferApi = createTransferApi(createApiClient({
    baseUrl: "http://api.test",
    fetchImplementation: async (input, init) => {
      const responseBody = responseBodies[Math.min(requests.length, responseBodies.length - 1)];
      requests.push({
        body: typeof init?.body === "string" ? JSON.parse(init.body) : undefined,
        method: init?.method,
        path: String(input).replace("http://api.test", ""),
      });
      return Response.json(responseBody, { status });
    },
  }));

  return { requests, transferApi };
}

test("reads the club and the transfer passes of the player", async () => {
  const { requests, transferApi } = createTestApi([PLAYER]);

  assert.deepEqual(await transferApi.getPlayer(), { club: PLAYER.club, nextClub: null, transferPassesCount: 2 });
  assert.deepEqual(requests, [{ body: undefined, method: "GET", path: "/players/me" }]);
});

test("reads a player without club or items, and one with a scheduled transfer", async () => {
  assert.deepEqual(
    await createTestApi([{ club: null, items: [], nextClub: null }]).transferApi.getPlayer(),
    { club: null, nextClub: null, transferPassesCount: 0 },
  );
  assert.deepEqual((await createTestApi([{ ...PLAYER, nextClub: CLUB }]).transferApi.getPlayer()).nextClub, CLUB);
});

test("rejects a player that it cannot read", async () => {
  const unreadablePlayers = [
    null,
    "player",
    {},
    { ...PLAYER, club: undefined },
    { ...PLAYER, club: CLUB },
    { ...PLAYER, club: { ...PLAYER.club, role: "king" } },
    { ...PLAYER, nextClub: undefined },
    { ...PLAYER, nextClub: { id: "club-id" } },
    { ...PLAYER, items: null },
    { ...PLAYER, items: [{ id: "pass-id", quantity: "2", type: "transfer_pass" }] },
  ];

  for (const unreadablePlayer of unreadablePlayers) {
    await assert.rejects(createTestApi([unreadablePlayer]).transferApi.getPlayer());
  }
});

test("reads every page of the clubs", async () => {
  const firstPage = Array.from({ length: 100 }, (_, index) => ({ ...LISTED_CLUB, id: `club-${index}` }));
  const { requests, transferApi } = createTestApi([{ clubs: firstPage }, { clubs: [LISTED_CLUB] }]);

  assert.deepEqual(await transferApi.getClubs(), [...firstPage, LISTED_CLUB]);
  assert.deepEqual(requests.map(({ path }) => path), ["/clubs?limit=100&page=1", "/clubs?limit=100&page=2"]);
});

test("stops when the server repeats the same page forever", async () => {
  const { requests, transferApi } = createTestApi([{ clubs: Array(100).fill(LISTED_CLUB) }]);

  await transferApi.getClubs();
  assert.equal(requests.length, 20);
});

test("reads the clubs of the market, the players of a club and the received proposals", async () => {
  const market = createTestApi([{ clubs: [CLUB] }]);
  assert.deepEqual(await market.transferApi.getTransferMarketClubs(), [CLUB]);
  assert.equal(market.requests[0].path, "/transfer-market/clubs?limit=100&page=1");

  const clubPlayers = createTestApi([{ players: [CLUB_PLAYER] }]);
  assert.deepEqual(await clubPlayers.transferApi.getClubPlayers("club-id"), [CLUB_PLAYER]);
  assert.equal(clubPlayers.requests[0].path, "/clubs/club-id/players");

  const proposals = createTestApi([{ proposals: [PROPOSAL] }]);
  assert.deepEqual(await proposals.transferApi.getReceivedProposals(), [PROPOSAL]);
  assert.equal(proposals.requests[0].path, "/players/me/transfer-proposals?limit=100&page=1");
});

test("reads the transfer pass of the club", async () => {
  const { requests, transferApi } = createTestApi([{ items: [VIP_ITEM, TRANSFER_PASS_ITEM] }]);
  assert.deepEqual(await transferApi.getClubTransferPass("club-id"), { itemId: "pass-id", quantity: 2 });
  assert.equal(requests[0].path, "/clubs/club-id/items");

  assert.equal(await createTestApi([{ items: [VIP_ITEM] }]).transferApi.getClubTransferPass("club-id"), null);
  assert.equal(await createTestApi([{ items: [] }]).transferApi.getClubTransferPass("club-id"), null);
});

test("leaves out the entries that it cannot read, and rejects when none can be read", async () => {
  const lists = [
    {
      entry: LISTED_CLUB,
      load: (body: unknown) => createTestApi([body]).transferApi.getClubs(),
      name: "clubs",
      unreadable: [null, "club", {}, { ...LISTED_CLUB, id: 1 }, { ...LISTED_CLUB, logoUrl: 1 }, CLUB],
    },
    {
      entry: CLUB,
      load: (body: unknown) => createTestApi([body]).transferApi.getTransferMarketClubs(),
      name: "clubs",
      unreadable: [null, { ...CLUB, name: null }, { ...CLUB, logoUrl: undefined }],
    },
    {
      entry: CLUB_PLAYER,
      load: (body: unknown) => createTestApi([body]).transferApi.getClubPlayers("club-id"),
      name: "players",
      unreadable: [null, { ...CLUB_PLAYER, id: null }, { ...CLUB_PLAYER, name: 1 }, { ...CLUB_PLAYER, role: "king" }],
    },
    {
      entry: PROPOSAL,
      load: (body: unknown) => createTestApi([body]).transferApi.getReceivedProposals(),
      name: "proposals",
      unreadable: [
        null,
        { ...PROPOSAL, id: 1 },
        { ...PROPOSAL, createdAt: "yesterday" },
        { ...PROPOSAL, expiresAt: null },
        { ...PROPOSAL, proposerClub: null },
      ],
    },
  ];

  for (const { entry, load, name, unreadable } of lists) {
    assert.deepEqual(await load({ [name]: [...unreadable, entry] }), [entry]);
    assert.deepEqual(await load({ [name]: [] }), []);
    await assert.rejects(load({ [name]: unreadable }), /cannot be read/);
    await assert.rejects(load({}), /without the list/);
    await assert.rejects(load(null), /without the list/);
  }
});

test("sends the actions", async () => {
  const { requests, transferApi } = createTestApi([{ proposalId: "proposal-id", takesEffectNextRound: true }]);

  assert.equal(await transferApi.switchClub("club-id"), true);
  assert.equal(await transferApi.acceptProposal("proposal-id"), true);
  assert.equal(await transferApi.createProposal("player-id", "pass-id"), "proposal-id");
  await transferApi.denyProposal("proposal-id");
  await transferApi.cancelProposal("proposal-id");

  assert.deepEqual(requests, [
    { body: { targetClubId: "club-id" }, method: "POST", path: "/players/items/transfer-pass/use" },
    { body: undefined, method: "POST", path: "/transfer-proposals/proposal-id/accept" },
    {
      body: { targetPlayerId: "player-id", transferPassItemId: "pass-id" },
      method: "POST",
      path: "/transfer-proposals",
    },
    { body: undefined, method: "POST", path: "/transfer-proposals/proposal-id/deny" },
    { body: undefined, method: "POST", path: "/transfer-proposals/proposal-id/cancel" },
  ]);
});

test("an action that was done is not an error when its answer cannot be read", async () => {
  const { transferApi } = createTestApi([{ proposalId: 1, takesEffectNextRound: "yes" }]);

  assert.equal(await transferApi.switchClub("club-id"), null);
  assert.equal(await transferApi.acceptProposal("proposal-id"), null);
  assert.equal(await transferApi.createProposal("player-id", "pass-id"), null);
});

test("keeps the error of the API", async () => {
  const { transferApi } = createTestApi([{ error: "Transfer proposal is expired." }], 400);

  await assert.rejects(
    transferApi.acceptProposal("proposal-id"),
    (error) => error instanceof ApiError && error.serverMessage === "Transfer proposal is expired.",
  );
  await assert.rejects(transferApi.getPlayer(), ApiError);
});
