import assert from "node:assert/strict";
import { after, before, beforeEach, mock, test } from "node:test";
import { drizzle } from "drizzle-orm/pg-proxy";
import Fastify, { type FastifyInstance } from "fastify";
import { DELETED_PLAYER_NAME } from "@/config/deletedPlayer";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const PLAYER_ID = "22222222-2222-4222-8222-222222222222";
const OTHER_PLAYER_ID = "33333333-3333-4333-8333-333333333333";
const PREVIOUS_CLUB_ID = "44444444-4444-4444-8444-444444444444";
const NEW_CLUB_ID = "55555555-5555-4555-8555-555555555555";
const MOVEMENTS_URL = "/transfer-market/movements";

interface ExecutedQuery {
  sql: string;
  params: unknown[];
}

interface FakeState {
  session: { user: { id: string; role: string } } | null;
  rows: unknown[][];
}

let state: FakeState;
let fastify: FastifyInstance;
let transferMovementsSchema: (typeof import("@/services/transferMovements"))["transferMovementsSchema"];
let clubMembershipTransfer: typeof import("@/services/clubMembershipTransfer");
const executedQueries: ExecutedQuery[] = [];

// Runs the real repositories: the SQL is recorded and answered with `state.rows`
const fakeDb = drizzle(async (sql, params) => {
  executedQueries.push({ sql, params });
  return { rows: state.rows };
});

function mockModule(relativePath: string, namedExports: Record<string, unknown>) {
  mock.module(new URL(relativePath, import.meta.url).href, { namedExports });
}

before(async () => {
  // Mocking env also keeps the .env file from being loaded
  mockModule("../env/index.ts", { env: {} });
  mockModule("../lib/drizzle.ts", { db: fakeDb });
  mockModule("../lib/redis.ts", { redisClient: {} });
  mockModule("../lib/auth.ts", { auth: { api: { getSession: async () => state.session } } });

  ({ transferMovementsSchema } = await import("@/services/transferMovements"));
  clubMembershipTransfer = await import("@/services/clubMembershipTransfer");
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

beforeEach(() => {
  executedQueries.length = 0;
  state = { session: { user: { id: USER_ID, role: "user" } }, rows: [] };
});

// Same column order as the select of listLatestTransferMovements
function buildMovementRow(
  playerId: string,
  transferredAt: string,
  tookEffectNextRound: boolean,
  playerDeletedAt: string | null = null
) {
  return [
    playerId,
    `Player ${playerId[0]}`,
    playerDeletedAt,
    PREVIOUS_CLUB_ID,
    "Previous club",
    "https://cdn.test/previous.png",
    NEW_CLUB_ID,
    "New club",
    null,
    transferredAt,
    tookEffectNextRound,
  ];
}

function getMovements(query = "") {
  return fastify.inject({ method: "GET", url: `${MOVEMENTS_URL}${query}` });
}

test("returns 401 when logged out and 403 without gameplay access", async () => {
  state.session = null;
  assert.equal((await getMovements()).statusCode, 401);

  state.session = { user: { id: USER_ID, role: "admin" } };
  assert.equal((await getMovements()).statusCode, 403);

  assert.deepEqual(executedQueries, []);
});

test("returns the movements in the order of the query, with only the documented fields", async () => {
  state.rows = [
    buildMovementRow(PLAYER_ID, "2026-12-29 12:00:00.5+00", true),
    buildMovementRow(OTHER_PLAYER_ID, "2026-12-28 12:00:00+00", false),
  ];

  const response = await getMovements();

  assert.equal(response.statusCode, 200, response.body);
  transferMovementsSchema.parse(response.json());

  const fromClub = {
    id: PREVIOUS_CLUB_ID,
    name: "Previous club",
    logoUrl: "https://cdn.test/previous.png",
  };
  const toClub = { id: NEW_CLUB_ID, name: "New club", logoUrl: null };
  assert.deepEqual(response.json(), {
    movements: [
      {
        player: { id: PLAYER_ID, name: "Player 2", isDeleted: false },
        fromClub,
        toClub,
        transferredAt: "2026-12-29T12:00:00.500Z",
        tookEffectNextRound: true,
      },
      {
        player: { id: OTHER_PLAYER_ID, name: "Player 3", isDeleted: false },
        fromClub,
        toClub,
        transferredAt: "2026-12-28T12:00:00.000Z",
        tookEffectNextRound: false,
      },
    ],
  });
});

test("a deleted player is listed as retired, without the real name", async () => {
  state.rows = [
    buildMovementRow(PLAYER_ID, "2026-12-29 12:00:00+00", false, "2026-12-30 12:00:00+00"),
  ];

  const response = await getMovements();

  assert.deepEqual(response.json().movements[0].player, {
    id: PLAYER_ID,
    name: DELETED_PLAYER_NAME,
    isDeleted: true,
  });
  assert.doesNotMatch(response.body, /Player 2/);
});

test("queries only memberships the player already left, newest first", async () => {
  await getMovements();

  assert.equal(executedQueries.length, 1);
  assert.match(
    executedQueries[0].sql,
    /where "club_members"\."left_at" is not null order by "club_members"\."left_at" desc, "club_members"\."id" desc limit \$\d+$/
  );
});

test("limit is 20 by default and 100 at most", async () => {
  await getMovements();
  await getMovements("?limit=1");
  await getMovements("?limit=100");

  assert.deepEqual(
    executedQueries.map((query) => query.params.at(-1)),
    [20, 1, 100]
  );

  executedQueries.length = 0;

  for (const invalidLimit of ["0", "-1", "101", "1.5", "abc"]) {
    const response = await getMovements(`?limit=${invalidLimit}`);
    assert.equal(response.statusCode, 400, `limit=${invalidLimit}`);
  }

  assert.deepEqual(executedQueries, []);
});

test("a row outside the response schema is a server error, not an invalid request", async () => {
  state.rows = [buildMovementRow("not-a-uuid", "2026-12-29 12:00:00+00", false)];

  assert.equal((await getMovements()).statusCode, 500);
});

// The query above depends on this: `left_at` is only set when the player really changes clubs.
test("scheduling a transfer keeps the membership open and applying it closes the membership", async () => {
  const transfer = {
    // The fake driver has no transactions, and the repositories only need the query builder
    db: fakeDb as unknown as Parameters<
      typeof clubMembershipTransfer.transferPlayerToClub
    >[0]["db"],
    playerId: PLAYER_ID,
    currentClubId: PREVIOUS_CLUB_ID,
    destinationClubId: NEW_CLUB_ID,
    currentDate: new Date(),
  };
  state.rows = [[PLAYER_ID, PREVIOUS_CLUB_ID, "player", null]];

  await clubMembershipTransfer.transferPlayerToClub({ ...transfer, takesEffectNextRound: true });

  assert.equal(executedQueries.length, 1);
  assert.match(
    executedQueries[0].sql,
    /^update "club_members" set "role" = \$1, "next_club_id" = \$2 where/
  );

  executedQueries.length = 0;
  await clubMembershipTransfer.transferPlayerToClub({ ...transfer, takesEffectNextRound: false });

  // `next_club_id` is not cleared: it tells which transfers waited for the round to end
  assert.match(
    executedQueries[0].sql,
    /^update "club_members" set "role" = \$1, "left_at" = \$2 where/
  );
  assert.match(executedQueries.at(-1)!.sql, /^insert into "club_members"/);
});
