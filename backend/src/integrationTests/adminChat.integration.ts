import { useIntegrationServices } from "@/integrationTests/services";
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { eq } from "drizzle-orm";
import Fastify, { type FastifyInstance, type InjectOptions } from "fastify";
import { clubChatMessages, clubMembers, globalChatMessages, players, users } from "@/db/schema";
import {
  createClub,
  createPlayer,
  createSessionCookie,
  readPlayer,
} from "@/integrationTests/fixtures";
import { db } from "@/lib/drizzle";
import { adminRoutes } from "@/plugins/adminRoutes";
import { errorHandler } from "@/plugins/errorHandler";
import { protectedRoutes } from "@/plugins/protectedRoutes";

const NOW = new Date("2026-03-10T15:30:00.000Z");
const MINUTE_IN_MILLISECONDS = 60 * 1000;
const ADMIN_NAME = "Admin";
const ADMIN_EMAIL = "admin@throwaway.test";

interface TestMessage {
  id: string;
  body: string;
  isDeleted: boolean;
  club: { id: string; name: string } | null;
  sender: { id: string; name: string; club: { name: string } | null; isDeleted: boolean };
}

let fastify: FastifyInstance;
let clubId: string;
let otherClubId: string;
let adminUserId: string;
let adminCookie: string;

useIntegrationServices({ now: NOW });

before(async () => {
  fastify = Fastify();
  fastify.setErrorHandler(errorHandler);
  fastify.register(protectedRoutes);
  fastify.register(adminRoutes);
  await fastify.ready();
});

after(() => fastify.close());

beforeEach(async () => {
  clubId = await createClub("Cruzeiro");
  otherClubId = await createClub("Bahia");
  // Admins have no player
  [{ adminUserId }] = await db
    .insert(users)
    .values({ name: ADMIN_NAME, email: ADMIN_EMAIL, role: "admin" })
    .returning({ adminUserId: users.id });
  adminCookie = await createSessionCookie(adminUserId);
});

function minutesFromNow(minutes: number): Date {
  return new Date(NOW.getTime() + minutes * MINUTE_IN_MILLISECONDS);
}

async function createNamedPlayer(name: string, playerClubId?: string, deletedAt?: Date) {
  const player = await createPlayer({ clubId: playerClubId, deletedAt });
  await db.update(players).set({ name }).where(eq(players.id, player.playerId));
  return player;
}

async function send(
  method: "DELETE" | "GET" | "PATCH",
  url: string,
  {
    cookie = adminCookie,
    payload,
  }: { cookie?: string | null; payload?: InjectOptions["payload"] } = {}
) {
  const response = await fastify.inject({
    method,
    url,
    payload,
    headers: cookie ? { cookie } : {},
  });
  assert.ok(!response.body.includes("@throwaway.test"), "no email is sent");

  return { status: response.statusCode, body: response.body ? response.json() : null };
}

async function getOk(url: string) {
  const { status, body } = await send("GET", url);
  assert.equal(status, 200, JSON.stringify(body));
  return body;
}

async function getMessageBodies(url: string): Promise<string[]> {
  const { messages } = await getOk(url);
  return messages.map((message: TestMessage) => message.body);
}

test("the global chat is listed newest first, in pages, with the deleted messages", async () => {
  const { playerId } = await createNamedPlayer("Canhotinha10", clubId);
  const { playerId: retiredPlayerId } = await createNamedPlayer("Real name", undefined, NOW);
  // The last two were sent at the same time, so the id decides their order
  const insertedMessages = await db
    .insert(globalChatMessages)
    .values([
      { senderPlayerId: playerId, body: "first", createdAt: minutesFromNow(-3) },
      { senderPlayerId: retiredPlayerId, body: "second", createdAt: minutesFromNow(-2) },
      { senderPlayerId: playerId, body: "third", createdAt: minutesFromNow(-1) },
      { senderPlayerId: playerId, body: "fourth", createdAt: minutesFromNow(-1) },
    ])
    .returning({ id: globalChatMessages.id, body: globalChatMessages.body });
  const idByBody = Object.fromEntries(insertedMessages.map(({ id, body }) => [body, id]));
  assert.equal((await send("DELETE", `/admin/chat/global/${idByBody.first}`)).status, 204);

  const messages: TestMessage[] = [];
  let nextBefore: string | null = null;
  do {
    const page = await getOk(
      `/admin/chat/global?limit=1${nextBefore ? `&before=${nextBefore}` : ""}`
    );
    messages.push(...page.messages);
    ({ nextBefore } = page);
  } while (nextBefore);

  const sameTimeBodies =
    idByBody.third > idByBody.fourth ? ["third", "fourth"] : ["fourth", "third"];
  assert.deepEqual(
    messages.map(({ body, isDeleted }) => [body, isDeleted]),
    [
      [sameTimeBodies[0], false],
      [sameTimeBodies[1], false],
      ["second", false],
      ["first", true],
    ]
  );
  assert.deepEqual(
    messages.map(({ id }) => id),
    messages.map(({ body }) => idByBody[body])
  );
  assert.deepEqual(messages[3].sender, {
    id: playerId,
    name: "Canhotinha10",
    level: 1,
    club: { name: "Cruzeiro", logoUrl: null },
    isDeleted: false,
  });
  assert.deepEqual(
    [messages[2].sender.id, messages[2].sender.name, messages[2].sender.isDeleted],
    [retiredPlayerId, "Jogador aposentado", true]
  );
});

test("the club chat is listed for all clubs or for one, with the club of the chat", async () => {
  const { playerId } = await createNamedPlayer("Canhotinha10", clubId);
  await db.insert(clubChatMessages).values([
    { clubId, playerId, message: "Go Cruzeiro", createdAt: minutesFromNow(-3) },
    { clubId: otherClubId, playerId, message: "Go Bahia", createdAt: minutesFromNow(-2) },
    {
      clubId,
      playerId,
      message: "Deleted",
      createdAt: minutesFromNow(-1),
      deletedAt: NOW,
      deletedBy: adminUserId,
    },
  ]);
  // The player changed clubs after writing
  await db.update(clubMembers).set({ leftAt: NOW }).where(eq(clubMembers.playerId, playerId));
  await db.insert(clubMembers).values({ clubId: otherClubId, playerId });

  const { messages, nextBefore } = await getOk("/admin/chat/club");

  assert.equal(nextBefore, null);
  assert.deepEqual(
    messages.map(({ body, isDeleted, club, sender }: TestMessage) => [
      body,
      isDeleted,
      club,
      sender.club?.name,
    ]),
    [
      ["Deleted", true, { id: clubId, name: "Cruzeiro" }, "Bahia"],
      ["Go Bahia", false, { id: otherClubId, name: "Bahia" }, "Bahia"],
      ["Go Cruzeiro", false, { id: clubId, name: "Cruzeiro" }, "Bahia"],
    ]
  );
  assert.deepEqual(await getMessageBodies(`/admin/chat/club?clubId=${clubId}`), [
    "Deleted",
    "Go Cruzeiro",
  ]);
  assert.deepEqual(
    await getMessageBodies(`/admin/chat/club?clubId=${clubId}&before=${messages[0].id}`),
    ["Go Cruzeiro"]
  );
  assert.deepEqual(await getMessageBodies("/admin/chat/club?search=go"), [
    "Go Bahia",
    "Go Cruzeiro",
  ]);
});

test("the search finds a part of the text, in any case, and its wildcards are plain text", async () => {
  const { playerId } = await createNamedPlayer("Canhotinha10", clubId);
  await db.insert(globalChatMessages).values(
    ["Foi 100% gol", "Foi 1000 gols", "a_b", "acb"].map((body, index) => ({
      senderPlayerId: playerId,
      body,
      createdAt: minutesFromNow(-index),
    }))
  );

  const searchMessages = (search: string) =>
    getMessageBodies(`/admin/chat/global?search=${encodeURIComponent(search)}`);

  assert.deepEqual(await searchMessages("FOI"), ["Foi 100% gol", "Foi 1000 gols"]);
  assert.deepEqual(await searchMessages("100%"), ["Foi 100% gol"]);
  assert.deepEqual(await searchMessages("a_b"), ["a_b"]);
  assert.deepEqual(await searchMessages("penalty"), []);
});

test("the active mutes have the reason and who muted, until they end", async () => {
  const { playerId: laterPlayerId } = await createNamedPlayer("Later", clubId);
  const { playerId: soonerPlayerId } = await createNamedPlayer("Sooner");
  const { playerId: endedPlayerId } = await createNamedPlayer("Ended");
  const { playerId: deletedPlayerId } = await createNamedPlayer("Deleted");
  await createNamedPlayer("Never muted");
  const mute = async (playerId: string, until: Date | null, reason?: string) => {
    const { status } = await send("PATCH", `/admin/players/${playerId}/chat-mute`, {
      payload: { until, reason },
    });
    assert.equal(status, 200);
  };
  await mute(laterPlayerId, minutesFromNow(60), "Spam");
  await mute(soonerPlayerId, minutesFromNow(10), "Spam");
  await mute(deletedPlayerId, minutesFromNow(10), "Spam");
  // As in a mute from before the reason was required
  await db.update(players).set({ chatMuteReason: null }).where(eq(players.id, soonerPlayerId));
  await db.update(players).set({ deletedAt: NOW }).where(eq(players.id, deletedPlayerId));
  await db.update(players).set({ chatMutedUntil: NOW }).where(eq(players.id, endedPlayerId));

  const later = {
    player: { id: laterPlayerId, name: "Later" },
    chatMutedUntil: minutesFromNow(60).toISOString(),
    chatMuteReason: "Spam",
    chatMutedBy: { id: adminUserId, name: ADMIN_NAME },
  };
  const sooner = {
    player: { id: soonerPlayerId, name: "Sooner" },
    chatMutedUntil: minutesFromNow(10).toISOString(),
    chatMuteReason: null,
    chatMutedBy: { id: adminUserId, name: ADMIN_NAME },
  };
  assert.deepEqual(await getOk("/admin/chat/mutes"), {
    mutes: [sooner, later],
    page: 1,
    limit: 20,
    total: 2,
  });
  assert.deepEqual(await getOk("/admin/chat/mutes?page=2&limit=1"), {
    mutes: [later],
    page: 2,
    limit: 1,
    total: 2,
  });

  await mute(laterPlayerId, null);

  assert.deepEqual((await getOk("/admin/chat/mutes")).mutes, [sooner]);
  const unmutedPlayer = await readPlayer(laterPlayerId);
  assert.deepEqual(
    [unmutedPlayer.chatMutedUntil, unmutedPlayer.chatMuteReason, unmutedPlayer.chatMutedBy],
    [null, null, null]
  );
});

test("a mute without a reason is a 400 and keeps the player as it was", async () => {
  const { playerId } = await createNamedPlayer("Canhotinha10", clubId);
  const url = `/admin/players/${playerId}/chat-mute`;
  const until = minutesFromNow(60);

  assert.equal((await send("PATCH", url, { payload: { until } })).status, 400);
  assert.equal((await readPlayer(playerId)).chatMutedUntil, null);

  assert.equal((await send("PATCH", url, { payload: { until, reason: "Spam" } })).status, 200);
  assert.equal(
    (await send("PATCH", url, { payload: { until: minutesFromNow(90), reason: "  " } })).status,
    400
  );
  const mutedPlayer = await readPlayer(playerId);
  assert.deepEqual([mutedPlayer.chatMutedUntil, mutedPlayer.chatMuteReason], [until, "Spam"]);
});

test("the lookup returns the id of every player with the name, also without a club", async () => {
  const { playerId: longNamePlayerId } = await createNamedPlayer("A Canhotinha", clubId);
  const { playerId } = await createNamedPlayer("Canhotinha");
  await createNamedPlayer("Canhotinha", undefined, NOW);
  await createNamedPlayer("Zagueiro", clubId);

  assert.deepEqual(await getOk("/admin/players?search=canhotinha"), {
    players: [
      { id: playerId, name: "Canhotinha", club: null },
      { id: longNamePlayerId, name: "A Canhotinha", club: { id: clubId, name: "Cruzeiro" } },
    ],
    page: 1,
    limit: 20,
    total: 2,
  });
  const secondPage = await getOk("/admin/players?search=canhotinha&page=2&limit=1");
  assert.deepEqual(
    [secondPage.players.length, secondPage.players[0].id, secondPage.total],
    [1, longNamePlayerId, 2]
  );
  assert.deepEqual((await getOk("/admin/players?search=%25")).players, []);
});

test("every route is a 401 without a session and a 403 for a player", async () => {
  const { playerId, userId } = await createNamedPlayer("Canhotinha10", clubId);
  const playerCookie = await createSessionCookie(userId);
  const requests = [
    ["GET", "/admin/chat/global"],
    ["GET", "/admin/chat/club"],
    ["GET", "/admin/chat/mutes"],
    ["GET", "/admin/players?search=canhotinha"],
    ["PATCH", `/admin/players/${playerId}/chat-mute`],
  ] as const;

  for (const [method, url] of requests) {
    const payload = method === "PATCH" ? { until: null } : undefined;
    assert.equal((await send(method, url, { cookie: null, payload })).status, 401, url);
    assert.deepEqual(await send(method, url, { cookie: playerCookie, payload }), {
      status: 403,
      body: { error: "Forbidden" },
    });
  }
});

test("a muted player does not receive the reason nor the admin", async () => {
  const { playerId, userId } = await createNamedPlayer("Canhotinha10", clubId);
  await send("PATCH", `/admin/players/${playerId}/chat-mute`, {
    payload: { until: minutesFromNow(60), reason: "Spam" },
  });
  const cookie = await createSessionCookie(userId);

  const ownPlayer = await send("GET", "/players/me", { cookie });
  assert.equal(ownPlayer.status, 200);
  assert.doesNotMatch(JSON.stringify(ownPlayer.body), /Spam|chatMuteReason|chatMutedBy/);

  const { status, body } = await send("PATCH", `/players/${playerId}`, {
    cookie,
    payload: { playerName: "Canhotinha11" },
  });

  assert.equal(status, 200, JSON.stringify(body));
  assert.equal(body.player.name, "Canhotinha11");
  assert.equal(body.player.chatMutedUntil, minutesFromNow(60).toISOString());
  assert.ok(!("chatMuteReason" in body.player) && !("chatMutedBy" in body.player));
});
