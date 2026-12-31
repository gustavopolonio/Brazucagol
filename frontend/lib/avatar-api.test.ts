import assert from "node:assert/strict";
import { test } from "node:test";

import { DEFAULT_AVATAR_3D_CONFIG, type Avatar3dConfig } from "../components/avatar3d/avatar3dConfig.ts";
import { ApiError, createApiClient } from "./api-client.ts";
import { createAvatarApi } from "./avatar-api.ts";

const CONFIG: Avatar3dConfig = {
  ...DEFAULT_AVATAR_3D_CONFIG,
  backgroundId: "vestiario",
  dominantFoot: "left",
  hairId: "hair_afro",
  shirtNumber: 10,
};
const PAYLOAD = { ...CONFIG, version: 2 };

function createTestApi(responseBody: unknown, status = 200) {
  const requests: { body: unknown; method: string | undefined; url: string }[] = [];
  const api = createAvatarApi(createApiClient({
    baseUrl: "http://api.test",
    fetchImplementation: async (input, init) => {
      requests.push({
        body: init?.body === undefined ? undefined : JSON.parse(String(init.body)),
        method: init?.method,
        url: String(input),
      });
      return status === 204 ? new Response(null, { status }) : Response.json(responseBody, { status });
    },
  }));

  return { api, requests };
}

test("reads the avatar in use, without the version", async () => {
  const { api, requests } = createTestApi({ avatar: PAYLOAD });

  assert.deepEqual(await api.getAvatar(), CONFIG);
  assert.deepEqual(requests, [{ body: undefined, method: "GET", url: "http://api.test/players/me/avatar" }]);
});

test("a player without an avatar has the default one", async () => {
  assert.deepEqual(await createTestApi({ avatar: null }).api.getAvatar(), DEFAULT_AVATAR_3D_CONFIG);
});

test("an avatar without a background, or with an unknown one, has the default one and keeps the rest", async () => {
  for (const backgroundId of [undefined, "removed"]) {
    assert.deepEqual(await createTestApi({ avatar: { ...PAYLOAD, backgroundId } }).api.getAvatar(), { ...CONFIG, backgroundId: "campo" });
  }
});

test("an avatar that cannot be read is an error, never the default one", async () => {
  for (const responseBody of [null, {}, { avatar: "avatar" }, { avatar: CONFIG }, { avatar: { ...PAYLOAD, version: 3 } }]) {
    await assert.rejects(createTestApi(responseBody).api.getAvatar(), /cannot be read/);
  }
});

test("saves the avatar with every choice and its version", async () => {
  const { api, requests } = createTestApi({ avatar: PAYLOAD });

  assert.deepEqual(await api.saveAvatar(CONFIG), CONFIG);
  assert.deepEqual(requests, [{ body: { avatar: PAYLOAD }, method: "PUT", url: "http://api.test/players/me/avatar" }]);
});

test("reads the saved avatars and leaves out the ones that it cannot read", async () => {
  const savedAvatar = { config: PAYLOAD, createdAt: "2026-01-01T00:00:00.000Z", id: "avatar-1", name: "Titular" };
  const { api } = createTestApi({
    savedAvatars: [null, { ...savedAvatar, name: 1 }, { ...savedAvatar, config: CONFIG }, savedAvatar],
  });

  assert.deepEqual(await api.getSavedAvatars(), [{ config: CONFIG, id: "avatar-1", name: "Titular" }]);
  assert.deepEqual(await createTestApi({ savedAvatars: [] }).api.getSavedAvatars(), []);
  await assert.rejects(createTestApi({}).api.getSavedAvatars(), /without the list/);
});

test("creates, equips and deletes a saved avatar", async () => {
  const created = createTestApi({ savedAvatar: {} }, 201);
  await created.api.createSavedAvatar("Titular", CONFIG);
  assert.deepEqual(created.requests, [
    { body: { config: PAYLOAD, name: "Titular" }, method: "POST", url: "http://api.test/players/me/avatars" },
  ]);

  const equipped = createTestApi({ avatar: PAYLOAD });
  assert.deepEqual(await equipped.api.equipSavedAvatar("avatar-1"), CONFIG);
  assert.deepEqual(equipped.requests, [
    { body: undefined, method: "POST", url: "http://api.test/players/me/avatars/avatar-1/equip" },
  ]);

  const deleted = createTestApi(null, 204);
  await deleted.api.deleteSavedAvatar("avatar-1");
  assert.deepEqual(deleted.requests, [
    { body: undefined, method: "DELETE", url: "http://api.test/players/me/avatars/avatar-1" },
  ]);
});

test("a refusal of the API is an ApiError", async () => {
  await assert.rejects(
    createTestApi({ error: "Saved avatars limit reached." }, 409).api.createSavedAvatar("Titular", CONFIG),
    (error) => error instanceof ApiError && error.status === 409,
  );
});
