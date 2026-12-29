import assert from "node:assert/strict";
import { after, before, beforeEach, mock, test } from "node:test";
import { drizzle } from "drizzle-orm/pg-proxy";
import Fastify, { type FastifyInstance } from "fastify";
import { DELETED_PLAYER_NAME } from "@/config/deletedPlayer";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const PLAYER_ID = "22222222-2222-4222-8222-222222222222";
const DELETED_PLAYER_ID = "33333333-3333-4333-8333-333333333333";
const CLUB_ID = "44444444-4444-4444-8444-444444444444";
const MESSAGE_ID = "55555555-5555-4555-8555-555555555555";
const OTHER_MESSAGE_ID = "66666666-6666-4666-8666-666666666666";
const DELETED_PLAYER_REAL_NAME = "Real name";
const SENT_AT = "2026-12-29 12:00:00+00";

// Same column order as chatPlayerColumns
const PLAYER_COLUMNS = [PLAYER_ID, "Canhotinha10", 3, null, null, CLUB_ID, "Cruzeiro", null];
const DELETED_PLAYER_COLUMNS = [
  DELETED_PLAYER_ID,
  DELETED_PLAYER_REAL_NAME,
  7,
  "2026-12-30 12:00:00+00",
  null,
  null,
  null,
  null,
];
const PLAYER = {
  id: PLAYER_ID,
  name: "Canhotinha10",
  level: 3,
  club: { name: "Cruzeiro", logoUrl: null },
  isDeleted: false,
};
const DELETED_PLAYER = {
  id: DELETED_PLAYER_ID,
  name: DELETED_PLAYER_NAME,
  level: null,
  club: null,
  isDeleted: true,
};

let fastify: FastifyInstance;
// Rows of each query, in the order the queries run
let queryResults: unknown[][][];

// Runs the real repositories
const fakeDb = drizzle(async (sql) => {
  const rows = queryResults.shift();
  assert.ok(rows, `Unexpected query: ${sql}`);
  return { rows };
});

function mockModule(relativePath: string, namedExports: Record<string, unknown>) {
  mock.module(new URL(relativePath, import.meta.url).href, { namedExports });
}

before(async () => {
  // Mocking env also keeps the .env file from being loaded
  mockModule("../env/index.ts", { env: {} });
  mockModule("../lib/drizzle.ts", { db: fakeDb });
  mockModule("../lib/redis.ts", { redisClient: {} });
  mockModule("../lib/auth.ts", {
    auth: { api: { getSession: async () => ({ user: { id: USER_ID, role: "user" } }) } },
  });

  const { protectedRoutes } = await import("@/plugins/protectedRoutes");

  fastify = Fastify();
  fastify.register(protectedRoutes);
  await fastify.ready();
});

after(async () => {
  await fastify.close();
});

beforeEach(() => {
  // The first query of every request finds the logged player
  queryResults = [[[PLAYER_ID]]];
});

async function getChat(path: string) {
  const response = await fastify.inject({ method: "GET", url: `/chat${path}` });

  assert.equal(response.statusCode, 200, response.body);
  assert.deepEqual(queryResults, [], "every expected query ran");
  assert.ok(!response.body.includes(DELETED_PLAYER_REAL_NAME), "the real name is not sent");

  return response.json();
}

test("the global and the club chat keep the messages of a deleted player, without the real name", async () => {
  const messageRows = [
    [MESSAGE_ID, "Bye", SENT_AT, ...DELETED_PLAYER_COLUMNS],
    [OTHER_MESSAGE_ID, "Hi", SENT_AT, ...PLAYER_COLUMNS],
  ];

  queryResults.push(messageRows);
  const globalChat = await getChat("/global");

  // The club chat also reads the club of the logged player
  queryResults = [[[PLAYER_ID]], [PLAYER_COLUMNS], messageRows];
  const clubChat = await getChat("/club");

  for (const { messages } of [globalChat, clubChat]) {
    assert.deepEqual(
      messages.map((message: { body: string; sender: unknown }) => [message.body, message.sender]),
      [
        ["Bye", DELETED_PLAYER],
        ["Hi", PLAYER],
      ]
    );
  }
});

test("a private conversation with a deleted player does not have the real name", async () => {
  queryResults.push(
    [DELETED_PLAYER_COLUMNS],
    [[MESSAGE_ID, "Bye", SENT_AT, PLAYER_ID, null, ...DELETED_PLAYER_COLUMNS]]
  );

  const history = await getChat(`/private/${DELETED_PLAYER_ID}`);

  assert.deepEqual(history.player, DELETED_PLAYER);
  assert.deepEqual(history.messages[0].sender, DELETED_PLAYER);
});

test("the list of private conversations does not have the real name of a deleted player", async () => {
  queryResults.push([
    [...DELETED_PLAYER_COLUMNS, MESSAGE_ID, "Bye", SENT_AT, null, DELETED_PLAYER_ID, 1],
  ]);

  const { conversations } = await getChat("/private/conversations");

  assert.deepEqual(conversations[0].player, DELETED_PLAYER);
});
