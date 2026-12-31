import assert from "node:assert/strict";
import { test } from "node:test";

import { ApiError, createApiClient } from "./api-client.ts";
import { createClubsApi } from "./clubs-api.ts";

const CLUB = {
  division: { name: "Série A", number: 1 },
  id: "club-id",
  logoUrl: "https://crests.test/club.png",
  membersCount: 3,
  name: "Aurora Paulista",
  president: { id: "player-id", name: "Canhotinha10" },
  primaryColor: "#112233",
  region: "SP",
  resources: { coins: 1500, vipsCount: 2 },
  secondaryColor: "#ffffff",
  stadium: "Estádio da Aurora",
  vicePresident: null,
};
const MEMBER = { avatar: null, id: "player-id", levelIconUrl: "level-1", name: "Canhotinha10", role: "president" };
const ITEM = {
  durationSeconds: 86_400,
  id: "vip-id",
  lots: [{ expiresAt: "2027-07-18T22:00:00.000Z", expiryType: "end_of_next_season", quantity: 2 }],
  name: "VIP 1 dia",
  quantity: 2,
  type: "vip",
};
const SQUAD_PLAYER = { id: "player-id", name: "Canhotinha10" };

function createTestApi(responseBody: unknown, status = 200) {
  const paths: string[] = [];
  const clubsApi = createClubsApi(createApiClient({
    baseUrl: "http://api.test",
    fetchImplementation: async (input) => {
      paths.push(String(input).replace("http://api.test", ""));
      return Response.json(responseBody, { status });
    },
  }));

  return { clubsApi, paths };
}

test("reads a club, with and without what may be missing", async () => {
  const { clubsApi, paths } = createTestApi(CLUB);
  assert.deepEqual(await clubsApi.getClub("club-id"), CLUB);
  assert.deepEqual(paths, ["/clubs/club-id"]);

  const smallClub = { ...CLUB, division: null, logoUrl: null, region: null, resources: null, stadium: null };
  assert.deepEqual(await createTestApi(smallClub).clubsApi.getClub("club-id"), smallClub);
});

test("a club that does not exist, or an id that is not one, is not an error", async () => {
  assert.equal(await createTestApi({ error: "Club not found." }, 404).clubsApi.getClub("club-id"), null);

  const { clubsApi, paths } = createTestApi({ error: "ValidationError" }, 400);
  assert.equal(await clubsApi.getClub("../players/me"), null);
  assert.deepEqual(paths, ["/clubs/..%2Fplayers%2Fme"]);

  await assert.rejects(createTestApi({ error: "InternalServerError" }, 500).clubsApi.getClub("club-id"), ApiError);
});

test("rejects a club that it cannot read", async () => {
  const unreadableClubs = [
    null,
    "club",
    {},
    { ...CLUB, id: 1 },
    { ...CLUB, name: null },
    { ...CLUB, logoUrl: undefined },
    { ...CLUB, membersCount: "3" },
    { ...CLUB, primaryColor: null },
    { ...CLUB, division: undefined },
    { ...CLUB, division: { name: "Série A" } },
    { ...CLUB, resources: undefined },
    { ...CLUB, resources: { coins: "1500", vipsCount: 2 } },
  ];

  for (const unreadableClub of unreadableClubs) {
    await assert.rejects(createTestApi(unreadableClub).clubsApi.getClub("club-id"), /cannot be read/);
  }
});

test("leaves out the entries that it cannot read, and rejects when none can be read", async () => {
  const lists = [
    {
      entry: MEMBER,
      load: (body: object) => createTestApi(body).clubsApi.getMembers("club-id"),
      name: "players",
      unreadable: [null, { ...MEMBER, id: 1 }, { ...MEMBER, role: "king" }, { ...MEMBER, levelIconUrl: undefined }],
    },
    {
      entry: ITEM,
      load: async (body: object) => (await createTestApi({ expiredItems: [], ...body }).clubsApi.getItems("club-id")).items,
      name: "items",
      unreadable: [
        null,
        { ...ITEM, name: null },
        { ...ITEM, quantity: "2" },
        { ...ITEM, type: "boots" },
        { ...ITEM, lots: undefined },
      ],
    },
    {
      entry: ITEM,
      load: async (body: object) => (await createTestApi({ items: [], ...body }).clubsApi.getItems("club-id")).expiredItems,
      name: "expiredItems",
      unreadable: [null, { ...ITEM, lots: [null] }],
    },
    {
      entry: SQUAD_PLAYER,
      load: async (body: object) =>
        (await createTestApi({ ...body, maxPlayers: 11 }).clubsApi.getCupSquad("club-id", "cup-id")).players,
      name: "players",
      unreadable: [null, { ...SQUAD_PLAYER, id: 1 }, { ...SQUAD_PLAYER, name: null }],
    },
  ];

  for (const { entry, load, name, unreadable } of lists) {
    assert.deepEqual(await load({ [name]: [...unreadable, entry] }), [entry]);
    assert.deepEqual(await load({ [name]: [] }), []);
    await assert.rejects(load({ [name]: unreadable }), /cannot be read/);
    await assert.rejects(load({}), /without the list/);
  }
});

test("asks for the members, the items and the cup squad of the club", async () => {
  const members = createTestApi({ players: [] });
  await members.clubsApi.getMembers("club-id");
  assert.deepEqual(members.paths, ["/clubs/club-id/players"]);

  const items = createTestApi({ expiredItems: [], items: [] });
  await items.clubsApi.getItems("club-id");
  assert.deepEqual(items.paths, ["/clubs/club-id/items"]);

  const squad = createTestApi({ clubId: "club-id", competitionId: "cup-id", maxPlayers: 11, players: [SQUAD_PLAYER] });
  assert.deepEqual(await squad.clubsApi.getCupSquad("club-id", "cup-id"), { maxPlayers: 11, players: [SQUAD_PLAYER] });
  assert.deepEqual(squad.paths, ["/clubs/club-id/cups/cup-id/squad"]);

  await assert.rejects(createTestApi({ players: [] }).clubsApi.getCupSquad("club-id", "cup-id"), /cannot be read/);
});
