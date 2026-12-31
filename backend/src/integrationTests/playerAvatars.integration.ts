import { useIntegrationServices } from "@/integrationTests/services";
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { eq } from "drizzle-orm";
import Fastify, { type FastifyInstance, type InjectOptions } from "fastify";
import { players, playerSavedAvatars, users } from "@/db/schema";
import {
  createClub,
  createPlayer,
  createSessionCookie,
  readPlayer,
} from "@/integrationTests/fixtures";
import { db } from "@/lib/drizzle";
import { errorHandler } from "@/plugins/errorHandler";
import { protectedRoutes } from "@/plugins/protectedRoutes";
import { publicClubsRoutes } from "@/routes/clubs";
import { publicPlayersRoutes } from "@/routes/players";
import { MAX_SAVED_AVATARS_PER_PLAYER } from "@/services/playerAvatars";
import {
  DEFAULT_AVATAR_CONFIG,
  type PlayerAvatarConfig,
  type StoredAvatarConfig,
} from "@/utils/avatarConfig";

const NOW = new Date("2026-03-10T15:30:00.000Z");
const EQUIPPED_URL = "/players/me/avatar";
const SAVED_URL = "/players/me/avatars";
const UNKNOWN_AVATAR_ID = "11111111-1111-4111-8111-111111111111";

const LEFT_FOOTED_AVATAR: PlayerAvatarConfig = {
  ...DEFAULT_AVATAR_CONFIG,
  dominantFoot: "left",
  hairId: "hair_afro",
  shirtNumber: 10,
  backgroundId: "vestiario",
};
const BALD_AVATAR: PlayerAvatarConfig = { ...DEFAULT_AVATAR_CONFIG, hairId: "hair_bald" };
const LEGACY_AVATAR = { bodyId: "avatar_01", hairId: "hair_01", noseId: "nose_02" };

interface TestPlayer {
  playerId: string;
  userId: string;
  cookie: string;
}

let fastify: FastifyInstance;
let clubId: string;
let owner: TestPlayer;
let otherPlayer: TestPlayer;

useIntegrationServices({ now: NOW });

before(async () => {
  fastify = Fastify();
  fastify.setErrorHandler(errorHandler);
  fastify.register(publicPlayersRoutes);
  fastify.register(publicClubsRoutes);
  fastify.register(protectedRoutes);
  await fastify.ready();
});

after(() => fastify.close());

beforeEach(async () => {
  clubId = await createClub("Club");
  owner = await createLoggedPlayer();
  otherPlayer = await createLoggedPlayer();
});

async function createLoggedPlayer(): Promise<TestPlayer> {
  const { playerId, userId } = await createPlayer({ clubId });

  return { playerId, userId, cookie: await createSessionCookie(userId) };
}

async function send(
  player: TestPlayer | null,
  method: "DELETE" | "GET" | "PATCH" | "POST" | "PUT",
  url: string,
  payload?: InjectOptions["payload"]
) {
  const response = await fastify.inject({
    method,
    url,
    payload,
    headers: player ? { cookie: player.cookie } : {},
  });

  return { status: response.statusCode, body: response.body ? response.json() : null };
}

async function saveAvatar(player: TestPlayer, name: string, config = LEFT_FOOTED_AVATAR) {
  const { status, body } = await send(player, "POST", SAVED_URL, { name, config });
  assert.equal(status, 201, JSON.stringify(body));
  return body.savedAvatar as { id: string; name: string; config: PlayerAvatarConfig };
}

async function getSavedAvatars(player: TestPlayer) {
  const { status, body } = await send(player, "GET", SAVED_URL);
  assert.equal(status, 200);
  return body.savedAvatars as { id: string; name: string; config: PlayerAvatarConfig }[];
}

async function getEquippedAvatar(player: TestPlayer) {
  const { status, body } = await send(player, "GET", EQUIPPED_URL);
  assert.equal(status, 200);
  return body.avatar as PlayerAvatarConfig | null;
}

/** Without the API, which only accepts the current avatars. */
async function storeAvatarAsItIs(
  { playerId }: TestPlayer,
  config: StoredAvatarConfig
): Promise<string> {
  await db.update(players).set({ avatar: config }).where(eq(players.id, playerId));
  const [savedAvatar] = await db
    .insert(playerSavedAvatars)
    .values({ playerId, name: "Old", config })
    .returning({ id: playerSavedAvatars.id });
  return savedAvatar.id;
}

test("the avatar is null until it is saved, and then has every choice, with the foot", async () => {
  assert.equal(await getEquippedAvatar(owner), null);

  const { status, body } = await send(owner, "PUT", EQUIPPED_URL, { avatar: LEFT_FOOTED_AVATAR });

  assert.equal(status, 200);
  assert.deepEqual(body, { avatar: LEFT_FOOTED_AVATAR });
  assert.deepEqual(await getEquippedAvatar(owner), LEFT_FOOTED_AVATAR);
  assert.deepEqual((await readPlayer(owner.playerId)).avatar, LEFT_FOOTED_AVATAR);
  assert.equal(await getEquippedAvatar(otherPlayer), null);
});

test("an invalid avatar is a 400 in every route that writes one, and changes nothing", async () => {
  const { id } = await saveAvatar(owner, "Valid");
  const invalidAvatars = [
    { ...LEFT_FOOTED_AVATAR, hairId: "hair_unknown" },
    { ...LEFT_FOOTED_AVATAR, backgroundId: "background_unknown" },
    { ...LEFT_FOOTED_AVATAR, unknownField: true },
    { ...LEFT_FOOTED_AVATAR, version: undefined },
    LEGACY_AVATAR,
    null,
  ];

  for (const avatar of invalidAvatars) {
    const responses = [
      await send(owner, "PUT", EQUIPPED_URL, { avatar }),
      await send(owner, "POST", SAVED_URL, { name: "Invalid", config: avatar }),
      await send(owner, "PATCH", `${SAVED_URL}/${id}`, { config: avatar }),
    ];
    assert.deepEqual(
      responses.map(({ status, body }) => [status, body.error]),
      Array(3).fill([400, "ValidationError"])
    );
  }

  const unknownBodyField = { avatar: LEFT_FOOTED_AVATAR, playerId: otherPlayer.playerId };
  assert.equal((await send(owner, "PUT", EQUIPPED_URL, unknownBodyField)).status, 400);
  assert.equal(await getEquippedAvatar(owner), null);
  assert.deepEqual(
    (await getSavedAvatars(owner)).map(({ name, config }) => ({ name, config })),
    [{ name: "Valid", config: LEFT_FOOTED_AVATAR }]
  );
});

test("a body over the size limit is a 413", async () => {
  const { id } = await saveAvatar(owner, "Valid");
  const padding = "a".repeat(5_000);

  const responses = [
    await send(owner, "PUT", EQUIPPED_URL, { avatar: LEFT_FOOTED_AVATAR, padding }),
    await send(owner, "POST", SAVED_URL, { name: padding, config: LEFT_FOOTED_AVATAR }),
    await send(owner, "PATCH", `${SAVED_URL}/${id}`, { name: padding }),
  ];

  assert.deepEqual(
    responses.map(({ status }) => status),
    [413, 413, 413]
  );
});

test("saves, lists, changes, equips and deletes the avatars of the player", async () => {
  const leftFooted = await saveAvatar(owner, "  Canhoto  ");
  const bald = await saveAvatar(owner, "Careca", BALD_AVATAR);
  assert.equal(leftFooted.name, "Canhoto");
  assert.equal(await getEquippedAvatar(owner), null);

  const equipped = await send(owner, "POST", `${SAVED_URL}/${leftFooted.id}/equip`);
  assert.deepEqual(equipped, { status: 200, body: { avatar: LEFT_FOOTED_AVATAR } });
  assert.deepEqual(await getEquippedAvatar(owner), LEFT_FOOTED_AVATAR);

  // The equipped avatar is a copy: it stays when the saved one changes or is deleted
  const changed = await send(owner, "PATCH", `${SAVED_URL}/${leftFooted.id}`, {
    config: BALD_AVATAR,
  });
  assert.equal(changed.status, 200);
  assert.deepEqual(changed.body.savedAvatar.config, BALD_AVATAR);
  assert.equal(changed.body.savedAvatar.name, "Canhoto");
  assert.equal((await send(owner, "DELETE", `${SAVED_URL}/${leftFooted.id}`)).status, 204);
  assert.deepEqual(await getEquippedAvatar(owner), LEFT_FOOTED_AVATAR);
  assert.deepEqual(
    (await getSavedAvatars(owner)).map(({ id }) => id),
    [bald.id]
  );
});

test("a name is used once, and a refused name saves nothing", async () => {
  await saveAvatar(owner, "Titular");

  for (const [name, expectedStatus] of [
    ["Titular", 409],
    [" ", 400],
    ["a".repeat(41), 400],
    ["line\nbreak", 400],
  ] as const) {
    const { status } = await send(owner, "POST", SAVED_URL, { name, config: BALD_AVATAR });
    assert.equal(status, expectedStatus, JSON.stringify(name));
  }

  assert.equal((await getSavedAvatars(owner)).length, 1);
  await saveAvatar(otherPlayer, "Titular");
});

test("a player never has more saved avatars than the limit, also with concurrent requests", async () => {
  const responses = await Promise.all(
    Array.from({ length: MAX_SAVED_AVATARS_PER_PLAYER + 3 }, (_, index) =>
      send(owner, "POST", SAVED_URL, { name: `Avatar ${index}`, config: BALD_AVATAR })
    )
  );
  const refused = responses.filter(({ status }) => status !== 201);

  assert.deepEqual(refused, Array(3).fill({ status: 409, body: refused[0].body }));
  assert.deepEqual(refused[0].body, { error: "Saved avatars limit reached." });
  assert.equal((await getSavedAvatars(owner)).length, MAX_SAVED_AVATARS_PER_PLAYER);
  // The limit is of each player
  await saveAvatar(otherPlayer, "Titular");
});

test("the avatar of another player is not found and does not change", async () => {
  const { id } = await saveAvatar(owner, "Titular");

  for (const avatarId of [id, UNKNOWN_AVATAR_ID]) {
    const responses = [
      await send(otherPlayer, "PATCH", `${SAVED_URL}/${avatarId}`, { name: "Stolen" }),
      await send(otherPlayer, "POST", `${SAVED_URL}/${avatarId}/equip`),
      await send(otherPlayer, "DELETE", `${SAVED_URL}/${avatarId}`),
    ];
    assert.deepEqual(
      responses,
      Array(3).fill({ status: 404, body: { error: "Saved avatar not found." } })
    );
  }

  assert.deepEqual(await getSavedAvatars(otherPlayer), []);
  assert.equal(await getEquippedAvatar(otherPlayer), null);
  assert.deepEqual(
    (await getSavedAvatars(owner)).map(({ name }) => name),
    ["Titular"]
  );
});

test("a 2D avatar is answered as the default 3D one, and can be equipped and replaced", async () => {
  const savedAvatarId = await storeAvatarAsItIs(owner, LEGACY_AVATAR);
  const { name: ownerName } = await readPlayer(owner.playerId);

  assert.deepEqual(await getEquippedAvatar(owner), DEFAULT_AVATAR_CONFIG);
  const [{ name, config }] = await getSavedAvatars(owner);
  assert.deepEqual({ name, config }, { name: "Old", config: DEFAULT_AVATAR_CONFIG });

  // The public routes that show the avatar
  const profile = await send(null, "GET", `/players?playerName=${ownerName}`);
  assert.deepEqual(profile.body.avatar, DEFAULT_AVATAR_CONFIG);
  const { body: clubBody } = await send(null, "GET", `/clubs/${clubId}/players`);
  const avatarsByPlayerId = Object.fromEntries(
    clubBody.players.map((player: { id: string; avatar: unknown }) => [player.id, player.avatar])
  );
  assert.deepEqual(avatarsByPlayerId, {
    [owner.playerId]: DEFAULT_AVATAR_CONFIG,
    [otherPlayer.playerId]: null,
  });

  // Reading does not change what is stored
  assert.deepEqual((await readPlayer(owner.playerId)).avatar, LEGACY_AVATAR);

  const renamed = await send(owner, "PATCH", `${SAVED_URL}/${savedAvatarId}`, { name: "Renamed" });
  assert.deepEqual(renamed.body.savedAvatar.config, DEFAULT_AVATAR_CONFIG);
  const equipped = await send(owner, "POST", `${SAVED_URL}/${savedAvatarId}/equip`);
  assert.deepEqual(equipped.body, { avatar: DEFAULT_AVATAR_CONFIG });
  assert.deepEqual((await readPlayer(owner.playerId)).avatar, DEFAULT_AVATAR_CONFIG);
});

test("the avatars stored before the background existed have the default one, and can change it", async () => {
  const { backgroundId, ...oldAvatar } = LEFT_FOOTED_AVATAR;
  assert.notEqual(backgroundId, DEFAULT_AVATAR_CONFIG.backgroundId);
  const expectedAvatar: PlayerAvatarConfig = { ...LEFT_FOOTED_AVATAR, backgroundId: "campo" };
  const savedAvatarId = await storeAvatarAsItIs(owner, oldAvatar as PlayerAvatarConfig);

  assert.deepEqual(await getEquippedAvatar(owner), expectedAvatar);
  assert.deepEqual((await getSavedAvatars(owner))[0].config, expectedAvatar);
  const { body: profile } = await send(null, "GET", `/players/${owner.playerId}/profile`);
  assert.deepEqual(profile.avatar, expectedAvatar);

  await send(owner, "PUT", EQUIPPED_URL, { avatar: LEFT_FOOTED_AVATAR });
  assert.deepEqual(await getEquippedAvatar(owner), LEFT_FOOTED_AVATAR);
  const { body: changedProfile } = await send(null, "GET", `/players/${owner.playerId}/profile`);
  assert.deepEqual(changedProfile.avatar, LEFT_FOOTED_AVATAR);

  const equipped = await send(owner, "POST", `${SAVED_URL}/${savedAvatarId}/equip`);
  assert.deepEqual(equipped.body, { avatar: expectedAvatar });
  assert.deepEqual((await readPlayer(owner.playerId)).avatar, expectedAvatar);
});

test("every route is a 401 without a session, a 403 for an admin and a 404 without a player", async () => {
  const { id } = await saveAvatar(owner, "Titular");
  const requests = [
    ["GET", EQUIPPED_URL],
    ["PUT", EQUIPPED_URL, { avatar: BALD_AVATAR }],
    ["GET", SAVED_URL],
    ["POST", SAVED_URL, { name: "Other", config: BALD_AVATAR }],
    ["PATCH", `${SAVED_URL}/${id}`, { name: "Other" }],
    ["POST", `${SAVED_URL}/${id}/equip`],
    ["DELETE", `${SAVED_URL}/${id}`],
  ] as const;
  const getStatuses = async (player: TestPlayer | null) => {
    const statuses: number[] = [];
    for (const [method, url, payload] of requests) {
      statuses.push((await send(player, method, url, payload)).status);
    }
    return statuses;
  };

  assert.deepEqual(await getStatuses(null), Array(requests.length).fill(401));

  await db.update(players).set({ deletedAt: NOW }).where(eq(players.id, otherPlayer.playerId));
  assert.deepEqual(await getStatuses(otherPlayer), Array(requests.length).fill(404));

  await db.update(users).set({ role: "admin" }).where(eq(users.id, owner.userId));
  assert.deepEqual(await getStatuses(owner), Array(requests.length).fill(403));
});
