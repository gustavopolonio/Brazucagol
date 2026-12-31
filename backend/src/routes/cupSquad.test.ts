import assert from "node:assert/strict";
import { after, before, beforeEach, mock, test } from "node:test";
import { drizzle } from "drizzle-orm/pg-proxy";
import Fastify, { type FastifyInstance } from "fastify";

const CLUB_ID = "11111111-1111-4111-8111-111111111111";
const COMPETITION_ID = "22222222-2222-4222-8222-222222222222";
const SQUAD_URL = `/clubs/${CLUB_ID}/cups/${COMPETITION_ID}/squad`;
const MAX_SQUAD_PLAYERS = 11;

interface FakePlayer {
  id: string;
  userId: string;
  name: string;
  isDeleted: boolean;
  isClubMember: boolean;
}

let fakePlayers: FakePlayer[];
let squadPlayerIds: string[];
let clubMatchStatus: "pending" | "in_progress";
let sessionPlayer: FakePlayer;
let fastify: FastifyInstance;

function buildId(prefix: string, index: number): string {
  return `${prefix}0000000-0000-4000-8000-${String(index).padStart(12, "0")}`;
}

function buildMembershipCells(player: FakePlayer) {
  return [CLUB_ID, player.id, player === fakePlayers[0] ? "president" : "player", null];
}

// Answers the SQL of the real repositories from the state above. The squad rows and the deleted_at
// filter follow the SQL that was sent, so the test fails when one of them is missing.
function runQuery(sql: string, params: unknown[]): unknown[][] {
  const findPlayers = (key: "id" | "userId") =>
    fakePlayers.filter((player) => params.includes(player[key]));

  if (sql.startsWith('update "users"')) {
    return [[sessionPlayer.userId]];
  }

  if (sql.startsWith('update "players"') && sql.includes('"deleted_at" = ')) {
    const deletedPlayers = findPlayers("userId");
    deletedPlayers.forEach((player) => (player.isDeleted = true));
    return deletedPlayers.map((player) => [player.id]);
  }

  if (sql.startsWith('update "club_members"') && sql.includes('"left_at" = ')) {
    const leavingPlayers = findPlayers("id");
    leavingPlayers.forEach((player) => (player.isClubMember = false));
    return leavingPlayers.map(buildMembershipCells);
  }

  if (sql.startsWith('delete from "cup_squad_players"')) {
    squadPlayerIds = sql.includes('"cup_squad_players"."player_id" = ')
      ? squadPlayerIds.filter((playerId) => !params.includes(playerId))
      : [];
    return [];
  }

  if (sql.startsWith('insert into "cup_squad_players"')) {
    squadPlayerIds.push(...findPlayers("id").map((player) => player.id));
    return [];
  }

  if (/^delete from "(sessions|accounts|player_saved_avatars)"/.test(sql)) {
    return [];
  }

  if (sql.includes('from "player_share_claims"')) {
    return [];
  }

  if (sql.includes('from "cup_squad_players" inner join "players"')) {
    const isDeletedHidden = sql.includes('"players"."deleted_at" is null');
    return fakePlayers
      .filter((player) => squadPlayerIds.includes(player.id))
      .filter((player) => !isDeletedHidden || !player.isDeleted)
      .map((player) => [player.id, player.name]);
  }

  if (sql.includes('from "club_members" inner join "players"')) {
    return findPlayers("id")
      .filter((player) => player.isClubMember && !player.isDeleted)
      .map((player) => [player.id]);
  }

  if (sql.includes('from "club_members"')) {
    return findPlayers("id")
      .filter((player) => player.isClubMember)
      .map(buildMembershipCells);
  }

  if (sql.includes('from "players"')) {
    return findPlayers("userId")
      .filter((player) => !player.isDeleted)
      .map((player) => [player.id]);
  }

  if (sql.includes('from "clubs"')) {
    return [[CLUB_ID]];
  }

  if (sql.includes('from "competitions"')) {
    return [[COMPETITION_ID, "cup", "Any name", { prizes: [], usesSquads: true }]];
  }

  if (sql.includes('from "matches"')) {
    return [[buildId("d", 1), clubMatchStatus]];
  }

  throw new Error(`Unexpected query: ${sql}`);
}

const fakeDb = drizzle(async (sql, params, method) => {
  const rows = runQuery(sql, params);

  if (method !== "execute") {
    return { rows };
  }

  // Raw queries (the row locks) read objects from `result.rows`
  const [membership] = rows;
  const rawRows = membership ? [{ clubId: membership[0], playerId: membership[1] }] : [];
  return { rows: { rows: rawRows } as unknown as unknown[] };
});

// The fake driver has no transactions
Object.assign(fakeDb, {
  transaction: async (callback: (transaction: typeof fakeDb) => Promise<unknown>) =>
    callback(fakeDb),
});

const fakeRedisTransaction = {
  zrem: () => fakeRedisTransaction,
  del: () => fakeRedisTransaction,
  exec: async () => [],
};

function mockModule(relativePath: string, namedExports: Record<string, unknown>) {
  mock.module(new URL(relativePath, import.meta.url).href, { namedExports });
}

before(async () => {
  // Mocking env also keeps the .env file from being loaded
  mockModule("../env/index.ts", { env: {} });
  mockModule("../lib/drizzle.ts", { db: fakeDb });
  mockModule("../lib/redis.ts", {
    redisClient: { multi: () => fakeRedisTransaction, scan: async () => ["0", []] },
  });
  mockModule("../lib/auth.ts", {
    auth: {
      api: {
        getSession: async () => ({
          user: {
            id: sessionPlayer.userId,
            role: "user",
            email: "player@example.test",
            hasPlayer: true,
          },
        }),
      },
    },
  });

  const { protectedRoutes } = await import("@/plugins/protectedRoutes");
  const { errorHandler } = await import("@/plugins/errorHandler");

  fastify = Fastify();
  fastify.setErrorHandler(errorHandler);
  fastify.register(protectedRoutes);
  await fastify.ready();
});

after(async () => {
  await fastify.close();
});

// A club with a full squad and one more member outside it. The first player is the president.
beforeEach(() => {
  fakePlayers = Array.from({ length: MAX_SQUAD_PLAYERS + 1 }, (_, index) => ({
    id: buildId("a", index),
    userId: buildId("b", index),
    name: `Real name ${index}.`,
    isDeleted: false,
    isClubMember: true,
  }));
  squadPlayerIds = fakePlayers.slice(0, MAX_SQUAD_PLAYERS).map((player) => player.id);
  clubMatchStatus = "pending";
  sessionPlayer = fakePlayers[0];
});

async function deleteAccount(player: FakePlayer) {
  sessionPlayer = player;
  const response = await fastify.inject({ method: "DELETE", url: "/users" });
  assert.equal(response.statusCode, 204, response.body);
  sessionPlayer = fakePlayers[0];
}

function getSquad() {
  return fastify.inject({ method: "GET", url: SQUAD_URL });
}

function putSquad(players: FakePlayer[]) {
  return fastify.inject({
    method: "PUT",
    url: SQUAD_URL,
    payload: { playerIds: players.map((player) => player.id) },
  });
}

function toSquadPlayers(players: FakePlayer[]) {
  return players.map((player) => ({ id: player.id, name: player.name }));
}

test("deleting an account removes the player from the squad", async () => {
  const deletedPlayer = fakePlayers[1];
  const responseBefore = await getSquad();
  assert.equal(responseBefore.statusCode, 200, responseBefore.body);
  assert.equal(responseBefore.json().players.length, MAX_SQUAD_PLAYERS);
  assert.ok(responseBefore.body.includes(deletedPlayer.name));

  await deleteAccount(deletedPlayer);

  // The row itself is gone, so the goals of the club do not count it in the squad size either
  assert.equal(squadPlayerIds.length, MAX_SQUAD_PLAYERS - 1);
  assert.ok(!squadPlayerIds.includes(deletedPlayer.id));

  const response = await getSquad();
  assert.equal(response.statusCode, 200, response.body);
  assert.deepEqual(
    response.json().players,
    toSquadPlayers([fakePlayers[0], ...fakePlayers.slice(2, MAX_SQUAD_PLAYERS)])
  );
  assert.ok(!response.body.includes(deletedPlayer.name));
});

test("a squad row left behind by a deleted player is not listed", async () => {
  const deletedPlayer = fakePlayers[1];
  deletedPlayer.isDeleted = true;

  const response = await getSquad();

  assert.equal(response.statusCode, 200, response.body);
  assert.ok(squadPlayerIds.includes(deletedPlayer.id));
  assert.equal(response.json().players.length, MAX_SQUAD_PLAYERS - 1);
  assert.ok(!response.body.includes(deletedPlayer.name));
});

test("the place of a deleted player can be filled, but not while the club is playing", async () => {
  const deletedPlayer = fakePlayers[1];
  const refilledSquad = fakePlayers.filter((player) => player !== deletedPlayer);
  clubMatchStatus = "in_progress";

  // The lock is for the managers of the squad: an account can be deleted at any time
  await deleteAccount(deletedPlayer);
  assert.equal(squadPlayerIds.length, MAX_SQUAD_PLAYERS - 1);
  assert.equal((await putSquad(refilledSquad)).statusCode, 409);
  assert.equal(squadPlayerIds.length, MAX_SQUAD_PLAYERS - 1);

  clubMatchStatus = "pending";
  assert.equal((await putSquad([deletedPlayer])).statusCode, 400);

  const response = await putSquad(refilledSquad);
  assert.equal(response.statusCode, 200, response.body);
  assert.deepEqual(response.json().players, toSquadPlayers(refilledSquad));
  assert.equal(refilledSquad.length, MAX_SQUAD_PLAYERS);
});
