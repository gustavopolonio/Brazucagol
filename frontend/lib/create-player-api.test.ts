import assert from "node:assert/strict";
import { test } from "node:test";

import { DEFAULT_AVATAR_3D_CONFIG, DEFAULT_CLUB_KIT } from "../components/avatar3d/avatar3dConfig.ts";
import { ApiError, createApiClient } from "./api-client.ts";
import { createCreatePlayerApi, type NewPlayer } from "./create-player-api.ts";

const CLUB = {
  division: { name: "Série A", number: 1 },
  id: "aurora-id",
  kit: DEFAULT_CLUB_KIT,
  logoUrl: "https://crests.test/aurora.png",
  name: "Aurora",
  primaryColor: "#112233",
  region: "SP",
  secondaryColor: "#ffffff",
  stadium: "Arena Aurora",
};
const CLUB_WITHOUT_EXTRAS = { ...CLUB, division: null, id: "estrela-id", kit: null, logoUrl: null, name: "Estrela", region: null, stadium: null };

const NEW_PLAYER: NewPlayer = {
  avatar: { ...DEFAULT_AVATAR_3D_CONFIG, hairId: "hair_spiky", shirtNumber: 10 },
  clubId: "aurora-id",
  inviteCode: null,
  playerName: "Canhotinha10",
};

/** Answers the requests with these bodies, and repeats the last one. */
function createTestApi(responseBodies: unknown[], status = 200) {
  const requests: { body: unknown; method: string | undefined; path: string }[] = [];
  const createPlayerApi = createCreatePlayerApi(createApiClient({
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

  return { createPlayerApi, requests };
}

test("reads every page of the clubs", async () => {
  const fullPage = Array.from({ length: 100 }, (_, clubIndex) => ({ ...CLUB, id: `club-${clubIndex}` }));
  const { createPlayerApi, requests } = createTestApi([{ clubs: fullPage }, { clubs: [CLUB_WITHOUT_EXTRAS] }]);
  const clubs = await createPlayerApi.getClubs();

  assert.equal(clubs.length, 101);
  assert.deepEqual(clubs[100], CLUB_WITHOUT_EXTRAS);
  assert.deepEqual(requests.map(({ path }) => path), ["/clubs?limit=100&page=1", "/clubs?limit=100&page=2"]);
});

test("stops when the server repeats the same full page forever", async () => {
  const { createPlayerApi, requests } = createTestApi([{ clubs: Array.from({ length: 100 }, () => CLUB) }]);

  await createPlayerApi.getClubs();
  assert.equal(requests.length, 20);
});

test("skips the clubs that it cannot read, and rejects a list without any that it can", async () => {
  const unreadableClubs = [
    null,
    "club",
    { ...CLUB, id: 1 },
    { ...CLUB, name: undefined },
    { ...CLUB, primaryColor: null },
    { ...CLUB, logoUrl: undefined },
    { ...CLUB, division: { name: "Série A" } },
  ];

  assert.deepEqual(await createTestApi([{ clubs: [...unreadableClubs, CLUB] }]).createPlayerApi.getClubs(), [CLUB]);
  assert.deepEqual(await createTestApi([{ clubs: [] }]).createPlayerApi.getClubs(), []);
  await assert.rejects(createTestApi([{ clubs: unreadableClubs }]).createPlayerApi.getClubs());

  for (const responseBody of [null, {}, { clubs: "none" }]) {
    await assert.rejects(createTestApi([responseBody]).createPlayerApi.getClubs());
  }
});

test("a club with a kit that cannot be read is in the list, without it", async () => {
  const { createPlayerApi } = createTestApi([{ clubs: [{ ...CLUB, kit: "blue" }, { ...CLUB, kit: undefined }] }]);

  assert.deepEqual(await createPlayerApi.getClubs(), [{ ...CLUB, kit: null }, { ...CLUB, kit: null }]);
});

test("reads the details of a club, with and without president", async () => {
  const details = { ...CLUB, membersCount: 3, president: { id: "player-id", name: "Canhotinha10" }, resources: null };
  const { createPlayerApi, requests } = createTestApi([details]);

  assert.deepEqual(await createPlayerApi.getClubDetails("aurora-id"), details);
  assert.equal(requests[0].path, "/clubs/aurora-id");
  assert.equal(
    (await createTestApi([{ ...details, president: null }]).createPlayerApi.getClubDetails("aurora-id")).president,
    null,
  );

  for (const responseBody of [null, {}, { ...details, membersCount: "3" }, { ...details, president: undefined }, { ...details, president: {} }]) {
    await assert.rejects(createTestApi([responseBody]).createPlayerApi.getClubDetails("aurora-id"));
  }
});

test("creates the player with the chosen avatar, in the version that the server accepts", async () => {
  const { createPlayerApi, requests } = createTestApi([{ club: CLUB, player: { id: "player-id" } }], 201);

  await createPlayerApi.createPlayer(NEW_PLAYER);
  assert.deepEqual(requests, [
    {
      body: { avatar: { ...NEW_PLAYER.avatar, version: 2 }, clubId: "aurora-id", playerName: "Canhotinha10" },
      method: "POST",
      path: "/players",
    },
  ]);
});

test("sends the code of who invited the player", async () => {
  const { createPlayerApi, requests } = createTestApi([{}], 201);

  await createPlayerApi.createPlayer({ ...NEW_PLAYER, inviteCode: "23456789ABCD" });
  assert.equal((requests[0].body as { inviteCode: unknown }).inviteCode, "23456789ABCD");
});

test("reads if the free transfer pass was given, also from an answer that does not say it", async () => {
  const cases: [unknown, boolean | null][] = [
    [{ freeTransferPass: { isGranted: true, itemId: "transfer-pass-id" } }, true],
    [{ freeTransferPass: { isGranted: false, itemId: null } }, false],
    [{ freeTransferPass: { isGranted: "true" } }, null],
    [{ freeTransferPass: null }, null],
    [{}, null],
    [null, null],
  ];

  for (const [responseBody, isFreeTransferPassGranted] of cases) {
    assert.equal(
      await createTestApi([responseBody], 201).createPlayerApi.createPlayer(NEW_PLAYER),
      isFreeTransferPassGranted,
    );
  }
});

test("rejects with the refusal of the server", async () => {
  await assert.rejects(
    createTestApi([{ error: "Player name already taken." }], 409).createPlayerApi.createPlayer(NEW_PLAYER),
    (error) => error instanceof ApiError && error.status === 409 && error.serverMessage === "Player name already taken.",
  );
});
