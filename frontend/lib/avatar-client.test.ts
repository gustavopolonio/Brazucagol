import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";

import { DEFAULT_AVATAR_3D_CONFIG, type Avatar3dConfig } from "../components/avatar3d/avatar3dConfig.ts";
import { usePlayerAvatar3dStore } from "../stores/playerAvatar3dStore.ts";
import { ApiError, NO_RESPONSE_STATUS } from "./api-client.ts";
import { createAvatarClient, type AvatarClient } from "./avatar-client.ts";

const SAVED_CONFIG: Avatar3dConfig = { ...DEFAULT_AVATAR_3D_CONFIG, dominantFoot: "left" };
const OTHER_CONFIG: Avatar3dConfig = { ...DEFAULT_AVATAR_3D_CONFIG, backgroundId: "vestiario", hairId: "hair_afro" };

let startedClient: AvatarClient | null = null;

async function letRequestsFinish() {
  for (let turn = 0; turn < 10; turn += 1) {
    await Promise.resolve();
  }
}

function failWith(status: number) {
  return async (): Promise<Avatar3dConfig> => {
    throw new ApiError({ serverMessage: null, status });
  };
}

/** The test plays the server: it changes `server`. */
function createTestClient() {
  const server = {
    equip: async (): Promise<Avatar3dConfig> => OTHER_CONFIG,
    load: async (): Promise<Avatar3dConfig> => SAVED_CONFIG,
    save: async (config: Avatar3dConfig): Promise<Avatar3dConfig> => config,
  };
  const counts = { loads: 0, sessionRefusals: 0 };
  const sentChanges: string[] = [];
  const client = createAvatarClient({
    api: {
      equipSavedAvatar: (savedAvatarId) => {
        sentChanges.push(`equip ${savedAvatarId}`);
        return server.equip();
      },
      getAvatar: () => {
        counts.loads += 1;
        return server.load();
      },
      saveAvatar: (config) => {
        sentChanges.push(`save ${config.hairId}`);
        return server.save(config);
      },
    },
  });
  startedClient = client;

  return {
    client,
    counts,
    sentChanges,
    server,
    start: async () => {
      client.start({ onSessionRefused: () => (counts.sessionRefusals += 1) });
      await letRequestsFinish();
    },
  };
}

function getShownAvatar() {
  const { avatar3dConfig, failure, isLoaded } = usePlayerAvatar3dStore.getState();
  return { avatar3dConfig, failure, isLoaded };
}

beforeEach(() => mock.timers.enable({ apis: ["Date", "setTimeout"], now: Date.UTC(2026, 0, 1) }));

afterEach(() => {
  startedClient?.stop();
  mock.timers.reset();
});

test("loads the avatar once, and is not loaded until then", async () => {
  const { client, counts, start } = createTestClient();
  client.reload();
  assert.equal(counts.loads, 0);

  const starting = start();
  assert.equal(getShownAvatar().isLoaded, false);
  await starting;

  assert.deepEqual(getShownAvatar(), { avatar3dConfig: SAVED_CONFIG, failure: null, isLoaded: true });
  mock.timers.tick(60 * 60_000);
  assert.equal(counts.loads, 1);
});

test("tries again after a failure, by itself or when the player asks", async () => {
  const { client, counts, server, start } = createTestClient();
  server.load = failWith(NO_RESPONSE_STATUS);
  await start();
  assert.equal(getShownAvatar().isLoaded, false);
  assert.equal(getShownAvatar().failure?.message, "Não foi possível falar com o servidor.");

  mock.timers.tick(1_000);
  await letRequestsFinish();
  assert.equal(counts.loads, 2);

  server.load = async () => SAVED_CONFIG;
  client.reload();
  assert.equal(getShownAvatar().failure, null);
  await letRequestsFinish();
  assert.deepEqual(getShownAvatar(), { avatar3dConfig: SAVED_CONFIG, failure: null, isLoaded: true });
  assert.equal(counts.sessionRefusals, 0);
});

test("tells once that the session was refused, and does not repeat the request", async () => {
  for (const status of [401, 403]) {
    const { client, counts, server, start } = createTestClient();
    server.load = failWith(status);
    await start();
    mock.timers.tick(60 * 60_000);
    await letRequestsFinish();

    assert.deepEqual(counts, { loads: 1, sessionRefusals: 1 });
    assert.equal(getShownAvatar().isLoaded, false);
    client.stop();
  }
});

test("shows the avatar that the server saved or equipped", async () => {
  const { client, start } = createTestClient();
  await start();

  assert.deepEqual(await client.save(OTHER_CONFIG), OTHER_CONFIG);
  assert.deepEqual(getShownAvatar().avatar3dConfig, OTHER_CONFIG);

  await client.save(SAVED_CONFIG);
  assert.deepEqual(await client.equip("avatar-1"), OTHER_CONFIG);
  assert.deepEqual(getShownAvatar().avatar3dConfig, OTHER_CONFIG);
});

test("a refused change keeps the avatar in use and does not stop the next change", async () => {
  const { client, server, start } = createTestClient();
  await start();
  server.save = failWith(400);

  await assert.rejects(client.save(OTHER_CONFIG), ApiError);
  assert.deepEqual(getShownAvatar(), { avatar3dConfig: SAVED_CONFIG, failure: null, isLoaded: true });

  await client.equip("avatar-1");
  assert.deepEqual(getShownAvatar().avatar3dConfig, OTHER_CONFIG);
});

test("sends one change at a time, in the order of the player", async () => {
  const { client, sentChanges, server, start } = createTestClient();
  await start();
  let answerSave = () => {};
  server.save = (config) => new Promise((resolve) => (answerSave = () => resolve(config)));

  const saving = client.save(SAVED_CONFIG);
  const equipping = client.equip("avatar-1");
  await letRequestsFinish();
  assert.deepEqual(sentChanges, ["save hair_curly"]);

  answerSave();
  await Promise.all([saving, equipping]);
  assert.deepEqual(sentChanges, ["save hair_curly", "equip avatar-1"]);
  assert.deepEqual(getShownAvatar().avatar3dConfig, OTHER_CONFIG);
});

test("an answer from before another account logged in is not shown", async () => {
  const { client, sentChanges, server, start } = createTestClient();
  await start();
  let answerSave = () => {};
  server.save = () => new Promise((resolve) => (answerSave = () => resolve(OTHER_CONFIG)));
  const saving = client.save(OTHER_CONFIG);
  const equipping = client.equip("avatar-1");
  await letRequestsFinish();

  client.stop();
  assert.deepEqual(getShownAvatar().avatar3dConfig, DEFAULT_AVATAR_3D_CONFIG);
  await start();
  answerSave();
  await saving;

  await assert.rejects(equipping, /session ended/);
  assert.deepEqual(sentChanges, ["save hair_afro"]);
  assert.deepEqual(getShownAvatar().avatar3dConfig, SAVED_CONFIG);
});
