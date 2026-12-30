import assert from "node:assert/strict";
import { after, before, beforeEach, mock, test } from "node:test";
import { drizzle } from "drizzle-orm/pg-proxy";
import Fastify, { type FastifyInstance } from "fastify";
import { DELETED_PLAYER_NAME } from "@/config/deletedPlayer";
import { createModuleMocker } from "@/testSupport/mockModule";

const ADMIN_USER_ID = "11111111-1111-4111-8111-111111111111";
const PLAYER_ID = "22222222-2222-4222-8222-222222222222";
const CLUB_ID = "44444444-4444-4444-8444-444444444444";
const MESSAGE_ID = "55555555-5555-4555-8555-555555555555";
const OTHER_MESSAGE_ID = "66666666-6666-4666-8666-666666666666";
const DELETED_PLAYER_REAL_NAME = "Real name";
const NOW = new Date("2026-12-29T12:00:00.000Z");
const MUTED_UNTIL = "2026-12-30T12:00:00.000Z";
const MUTE_URL = `/admin/players/${PLAYER_ID}/chat-mute`;

// Same column order as chatPlayerColumns
const SENDER_COLUMNS = [PLAYER_ID, "Canhotinha10", 3, null, null, CLUB_ID, "Cruzeiro", null];
const DELETED_SENDER_COLUMNS = [
  PLAYER_ID,
  DELETED_PLAYER_REAL_NAME,
  7,
  "2026-12-28 12:00:00+00",
  null,
  null,
  null,
  null,
];
const SENDER = {
  id: PLAYER_ID,
  name: "Canhotinha10",
  level: 3,
  club: { name: "Cruzeiro", logoUrl: null },
  isDeleted: false,
};

let fastify: FastifyInstance;
let session: { user: { id: string; role: string } } | null;
let queries: { text: string; parameters: unknown[] }[];
let getRowsOfQuery: (text: string) => unknown[][];

// Runs the real repositories
const fakeDb = drizzle(async (text, parameters) => {
  queries.push({ text, parameters });
  return { rows: getRowsOfQuery(text) };
});

const mockModule = createModuleMocker(import.meta.url);

before(async () => {
  // Mocking env also keeps the .env file from being loaded
  mockModule("../env/index.ts", { env: {} });
  mockModule("../lib/drizzle.ts", { db: fakeDb });
  mockModule("../lib/redis.ts", { redisClient: {} });
  mockModule("../lib/auth.ts", { auth: { api: { getSession: async () => session } } });

  const { adminRoutes } = await import("@/plugins/adminRoutes");
  const { errorHandler } = await import("@/plugins/errorHandler");

  mock.timers.enable({ apis: ["Date"], now: NOW });
  fastify = Fastify();
  fastify.setErrorHandler(errorHandler);
  fastify.register(adminRoutes);
  await fastify.ready();
});

after(async () => {
  mock.timers.reset();
  await fastify.close();
});

beforeEach(() => {
  session = { user: { id: ADMIN_USER_ID, role: "admin" } };
  queries = [];
  getRowsOfQuery = () => [];
});

async function get(url: string) {
  const response = await fastify.inject({ method: "GET", url });
  return { status: response.statusCode, body: response.json() };
}

async function mutePlayer(payload: Record<string, unknown>) {
  const response = await fastify.inject({ method: "PATCH", url: MUTE_URL, payload });
  return { status: response.statusCode, body: response.json() };
}

test("only an admin reaches the routes", async () => {
  const requests = [
    ["GET", "/admin/chat/global"],
    ["GET", "/admin/chat/club"],
    ["GET", "/admin/chat/mutes"],
    ["GET", "/admin/players?search=canhotinha"],
    ["PATCH", MUTE_URL],
  ] as const;

  for (const [refusedSession, expectedStatus] of [
    [null, 401],
    [{ user: { id: ADMIN_USER_ID, role: "user" } }, 403],
  ] as const) {
    session = refusedSession;

    for (const [method, url] of requests) {
      const { statusCode } = await fastify.inject({ method, url });
      assert.equal(statusCode, expectedStatus, `${method} ${url}`);
    }
  }

  assert.deepEqual(queries, []);
});

test("unknown and invalid parameters are a 400, without a query", async () => {
  const invalidUrls = [
    "/admin/chat/global?limit=101",
    "/admin/chat/global?limit=0",
    "/admin/chat/global?before=yesterday",
    "/admin/chat/global?search=",
    "/admin/chat/global?search=%00",
    `/admin/chat/global?search=${"a".repeat(101)}`,
    "/admin/chat/global?search=a&search=b",
    `/admin/chat/global?clubId=${CLUB_ID}`,
    "/admin/chat/club?clubId=cruzeiro",
    "/admin/chat/club?unknown=1",
    "/admin/chat/mutes?limit=101",
    "/admin/chat/mutes?page=0",
    "/admin/chat/mutes?unknown=1",
    "/admin/players",
    "/admin/players?search=%20",
    "/admin/players?search=a&limit=101",
    "/admin/players?search=a&unknown=1",
  ];

  for (const url of invalidUrls) {
    const { status, body } = await get(url);
    assert.deepEqual([status, body.error], [400, "ValidationError"], url);
  }

  assert.deepEqual(queries, []);
});

test("the global messages have the author and the deleted flag, and hide a deleted player", async () => {
  getRowsOfQuery = () => [
    [MESSAGE_ID, "Bye", "2026-12-29 11:00:00+00", null, ...DELETED_SENDER_COLUMNS],
    [OTHER_MESSAGE_ID, "Hi", "2026-12-29 10:00:00+00", "2026-12-29 10:30:00+00", ...SENDER_COLUMNS],
  ];

  const { status, body } = await get("/admin/chat/global?limit=2");

  assert.equal(status, 200);
  assert.deepEqual(body, {
    messages: [
      {
        id: MESSAGE_ID,
        scope: "global",
        body: "Bye",
        createdAt: "2026-12-29T11:00:00.000Z",
        isDeleted: false,
        club: null,
        sender: {
          id: PLAYER_ID,
          name: DELETED_PLAYER_NAME,
          level: null,
          club: null,
          isDeleted: true,
        },
      },
      {
        id: OTHER_MESSAGE_ID,
        scope: "global",
        body: "Hi",
        createdAt: "2026-12-29T10:00:00.000Z",
        isDeleted: true,
        club: null,
        sender: SENDER,
      },
    ],
    nextBefore: OTHER_MESSAGE_ID,
  });
});

test("the club messages have the club of the chat", async () => {
  const chatClub = { id: MESSAGE_ID, name: "Bahia" };
  getRowsOfQuery = () => [
    [
      OTHER_MESSAGE_ID,
      "Hi",
      "2026-12-29 10:00:00+00",
      null,
      chatClub.id,
      chatClub.name,
      ...SENDER_COLUMNS,
    ],
  ];

  const { body } = await get(`/admin/chat/club?clubId=${chatClub.id}`);

  assert.deepEqual(body, {
    messages: [
      {
        id: OTHER_MESSAGE_ID,
        scope: "club",
        body: "Hi",
        createdAt: "2026-12-29T10:00:00.000Z",
        isDeleted: false,
        club: chatClub,
        sender: SENDER,
      },
    ],
    nextBefore: null,
  });
});

test("a search escapes the wildcards of LIKE", async () => {
  getRowsOfQuery = (text) => (text.includes("count(*)") ? [[0]] : []);

  for (const path of ["chat/global?", "chat/club?", "players?"]) {
    queries = [];
    const { status } = await get(`/admin/${path}search=${encodeURIComponent(" 100%_\\ ")}`);

    assert.equal(status, 200);
    assert.ok(queries.length > 0);
    for (const { parameters } of queries) {
      assert.ok(parameters.includes("%100\\%\\_\\\\%"), JSON.stringify(parameters));
    }
  }
});

test("a mute saves the reason and the admin, and an unmute takes both away", async () => {
  getRowsOfQuery = () => [[PLAYER_ID, "2026-12-30 12:00:00+00", "Spam"]];
  const muted = await mutePlayer({ until: MUTED_UNTIL, reason: "  Spam " });

  assert.deepEqual(muted, {
    status: 200,
    body: { playerId: PLAYER_ID, chatMutedUntil: MUTED_UNTIL, chatMuteReason: "Spam" },
  });
  assert.deepEqual(queries[0].parameters, [MUTED_UNTIL, "Spam", ADMIN_USER_ID, PLAYER_ID]);

  queries = [];
  getRowsOfQuery = () => [[PLAYER_ID, null, null]];
  const unmuted = await mutePlayer({ until: null });

  assert.deepEqual(unmuted, {
    status: 200,
    body: { playerId: PLAYER_ID, chatMutedUntil: null, chatMuteReason: null },
  });
  assert.deepEqual(queries[0].parameters, [null, null, null, PLAYER_ID]);
});

test("a mute without a reason, or with an invalid one, is a 400", async () => {
  getRowsOfQuery = () => [[PLAYER_ID, "2026-12-30 12:00:00+00", "Spam"]];
  assert.equal((await mutePlayer({ until: MUTED_UNTIL, reason: "a".repeat(300) })).status, 200);

  queries = [];
  for (const payload of [
    { until: MUTED_UNTIL },
    { until: MUTED_UNTIL, reason: null },
    { until: MUTED_UNTIL, reason: "" },
    { until: MUTED_UNTIL, reason: " " },
    { until: MUTED_UNTIL, reason: "a".repeat(301) },
    { until: MUTED_UNTIL, reason: "line\nbreak" },
    { until: MUTED_UNTIL, reason: "Spam", unknown: "Spam" },
    { until: NOW.toISOString(), reason: "Spam" },
    { until: null, reason: "Spam" },
    { reason: "Spam" },
  ]) {
    const { status, body } = await mutePlayer(payload);
    assert.deepEqual([status, body.error], [400, "ValidationError"], JSON.stringify(payload));
  }
  assert.deepEqual(queries, []);
});

test("a mute of an unknown player is a 404", async () => {
  assert.deepEqual(await mutePlayer({ until: MUTED_UNTIL, reason: "Spam" }), {
    status: 404,
    body: { error: "player_not_found" },
  });
});

test("the active mutes and the player lookup are paged", async () => {
  getRowsOfQuery = (text) =>
    text.includes("count(*)")
      ? [[41]]
      : [[PLAYER_ID, "Canhotinha10", "2026-12-30 12:00:00+00", "Spam", null, null]];

  assert.deepEqual((await get("/admin/chat/mutes?page=3&limit=20")).body, {
    mutes: [
      {
        player: { id: PLAYER_ID, name: "Canhotinha10" },
        chatMutedUntil: MUTED_UNTIL,
        chatMuteReason: "Spam",
        chatMutedBy: null,
      },
    ],
    page: 3,
    limit: 20,
    total: 41,
  });
  assert.deepEqual(queries[0].parameters, [NOW.toISOString(), 20, 40]);

  queries = [];
  getRowsOfQuery = (text) =>
    text.includes("count(*)") ? [[1]] : [[PLAYER_ID, "Canhotinha10", null, null]];

  assert.deepEqual((await get("/admin/players?search=canhotinha")).body, {
    players: [{ id: PLAYER_ID, name: "Canhotinha10", club: null }],
    page: 1,
    limit: 20,
    total: 1,
  });
  assert.deepEqual(queries[0].parameters, ["%canhotinha%", 20]);
});
