import assert from "node:assert/strict";
import { after, before, beforeEach, mock, test } from "node:test";
import { drizzle } from "drizzle-orm/pg-proxy";
import Fastify, { type FastifyInstance } from "fastify";
import type { ClubRoleValue } from "@/repositories/clubMembersRepository";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const PLAYER_ID = "22222222-2222-4222-8222-222222222222";
const CLUB_ID = "33333333-3333-4333-8333-333333333333";
const OTHER_CLUB_ID = "44444444-4444-4444-8444-444444444444";
const MISSING_CLUB_ID = "55555555-5555-4555-8555-555555555555";
const TARGET_PLAYER_ID = "66666666-6666-4666-8666-666666666666";
const NEWEST_PROPOSAL_ID = "77777777-7777-4777-8777-777777777777";
const OLDEST_PROPOSAL_ID = "88888888-8888-4888-8888-888888888888";

interface ExecutedQuery {
  text: string;
  parameters: unknown[];
}

interface FakeState {
  session: { user: { id: string; role: string } } | null;
  hasPlayer: boolean;
  membership: { clubId: string; role: ClubRoleValue } | null;
  // Column order of the select in listSentClubTransferProposals
  proposalRows: string[][];
  total: number;
}

let state: FakeState;
let fastify: FastifyInstance;
let clubSentTransferProposalsPageSchema: (typeof import("@/services/clubSentTransferProposals"))["clubSentTransferProposalsPageSchema"];
const executedQueries: ExecutedQuery[] = [];

// The proposals repository is not mocked: its real SQL reaches this fake driver
const fakeDb = drizzle(async (text, parameters) => {
  executedQueries.push({ text, parameters });

  return { rows: text.startsWith("select count(*)") ? [[state.total]] : state.proposalRows };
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

  const playerRepository = await import("@/repositories/playerRepository");
  mockModule("../repositories/playerRepository.ts", {
    ...playerRepository,
    getPlayerIdByUserId: async () => (state.hasPlayer ? { id: PLAYER_ID } : null),
  });

  const clubRepository = await import("@/repositories/clubRepository");
  mockModule("../repositories/clubRepository.ts", {
    ...clubRepository,
    getClubById: async (clubId: string) => (clubId === MISSING_CLUB_ID ? null : { id: clubId }),
  });

  const clubMembersRepository = await import("@/repositories/clubMembersRepository");
  mockModule("../repositories/clubMembersRepository.ts", {
    ...clubMembersRepository,
    getClubMembershipByPlayerAndClub: async ({ clubId }: { clubId: string }) =>
      state.membership?.clubId === clubId ? state.membership : null,
  });

  ({ clubSentTransferProposalsPageSchema } = await import("@/services/clubSentTransferProposals"));
  const { protectedRoutes } = await import("@/plugins/protectedRoutes");
  const { errorHandler } = await import("@/plugins/errorHandler");

  fastify = Fastify();
  fastify.register(protectedRoutes);
  fastify.setErrorHandler(errorHandler);
  await fastify.ready();
});

after(async () => {
  await fastify.close();
});

beforeEach(() => {
  executedQueries.length = 0;
  state = {
    session: { user: { id: USER_ID, role: "user" } },
    hasPlayer: true,
    membership: { clubId: CLUB_ID, role: "president" },
    proposalRows: [
      [
        NEWEST_PROPOSAL_ID,
        "pending",
        "2026-03-02 12:00:00+00",
        "2026-03-09 12:00:00+00",
        TARGET_PLAYER_ID,
        "Target player",
      ],
      [
        OLDEST_PROPOSAL_ID,
        "denied",
        "2026-03-01 12:00:00+00",
        "2026-03-08 12:00:00+00",
        TARGET_PLAYER_ID,
        "Target player",
      ],
    ],
    total: 2,
  };
});

function requestProposals(clubId: string, queryString = "") {
  return fastify.inject({
    method: "GET",
    url: `/clubs/${clubId}/transfer-proposals${queryString}`,
  });
}

test("returns 401 when logged out", async () => {
  state.session = null;

  const response = await requestProposals(CLUB_ID);

  assert.equal(response.statusCode, 401);
  assert.deepEqual(executedQueries, []);
});

test("the roles that can send proposals see the sent proposals", async () => {
  for (const role of ["president", "vice_president"] as const) {
    state.membership = { clubId: CLUB_ID, role };

    const response = await requestProposals(CLUB_ID);

    assert.equal(response.statusCode, 200, response.body);
    assert.deepEqual(clubSentTransferProposalsPageSchema.parse(response.json()), {
      proposals: [
        {
          id: NEWEST_PROPOSAL_ID,
          status: "pending",
          targetPlayer: { id: TARGET_PLAYER_ID, name: "Target player" },
          createdAt: "2026-03-02T12:00:00.000Z",
          expiresAt: "2026-03-09T12:00:00.000Z",
        },
        {
          id: OLDEST_PROPOSAL_ID,
          status: "denied",
          targetPlayer: { id: TARGET_PLAYER_ID, name: "Target player" },
          createdAt: "2026-03-01T12:00:00.000Z",
          expiresAt: "2026-03-08T12:00:00.000Z",
        },
      ],
      page: 1,
      limit: 20,
      total: 2,
    });
  }
});

test("returns 403 for the other roles of the club", async () => {
  for (const role of ["director", "captain", "player"] as const) {
    state.membership = { clubId: CLUB_ID, role };

    const response = await requestProposals(CLUB_ID);

    assert.equal(response.statusCode, 403, role);
    assert.deepEqual(response.json(), {
      error: "Actor does not have permission to access this club resource.",
    });
  }

  assert.deepEqual(executedQueries, []);
});

test("returns 403 for the president of another club, a clubless player and a user without player", async () => {
  state.membership = { clubId: OTHER_CLUB_ID, role: "president" };
  assert.equal((await requestProposals(CLUB_ID)).statusCode, 403);

  state.membership = null;
  assert.equal((await requestProposals(CLUB_ID)).statusCode, 403);

  state.hasPlayer = false;
  assert.equal((await requestProposals(CLUB_ID)).statusCode, 403);

  assert.deepEqual(executedQueries, []);
});

test("returns 404 for a missing club", async () => {
  const response = await requestProposals(MISSING_CLUB_ID);

  assert.equal(response.statusCode, 404);
  assert.deepEqual(response.json(), { error: "Club not found." });
});

test("returns 400 for an invalid club id or invalid paging", async () => {
  assert.equal((await requestProposals("not-a-uuid")).statusCode, 400);

  for (const queryString of ["?limit=101", "?limit=0", "?page=0", "?page=abc"]) {
    assert.equal((await requestProposals(CLUB_ID, queryString)).statusCode, 400, queryString);
  }

  assert.deepEqual(executedQueries, []);
});

test("reads only the requested page of the club, newest first", async () => {
  state.proposalRows = [];
  state.total = 11;

  const response = await requestProposals(CLUB_ID, "?page=3&limit=5");

  assert.equal(response.statusCode, 200, response.body);
  assert.deepEqual(response.json(), { proposals: [], page: 3, limit: 5, total: 11 });

  const listQuery = executedQueries.find(({ text }) => text.includes("order by"));
  assert.ok(listQuery);
  assert.match(
    listQuery.text,
    /where "club_transfer_proposals"\."proposer_club_id" = \$1 order by "club_transfer_proposals"\."created_at" desc, "club_transfer_proposals"\."id" desc limit \$2 offset \$3$/
  );
  assert.deepEqual(listQuery.parameters, [CLUB_ID, 5, 10]);
});

test("a response that does not match the schema is a server error", async () => {
  state.proposalRows[0][1] = "unknown_status";

  const response = await requestProposals(CLUB_ID);

  assert.equal(response.statusCode, 500);
});
