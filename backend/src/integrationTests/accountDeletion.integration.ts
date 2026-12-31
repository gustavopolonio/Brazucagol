import { useIntegrationServices } from "@/integrationTests/services";
import assert from "node:assert/strict";
import { setTimeout as wait } from "node:timers/promises";
import { after, before, beforeEach, mock, test } from "node:test";
import { eq, sql } from "drizzle-orm";
import Fastify, { type FastifyInstance } from "fastify";
import { type Server } from "socket.io";
import { DELETED_PLAYER_NAME } from "@/config/deletedPlayer";
import {
  accounts,
  clubChatMessages,
  clubMembers,
  clubTransferProposals,
  globalChatMessages,
  paymentOrders,
  paymentTransactions,
  playerPrivateMessages,
  players,
  playerSavedAvatars,
  playerShareClaims,
  sessions,
  users,
} from "@/db/schema";
import {
  createClub,
  createPlayer,
  createSessionCookie,
  getTransferPassItemId,
  givePlayerItem,
  readAchievementCodes,
  readActiveMemberships,
  readPlayer,
  readPlayerTotalStats,
} from "@/integrationTests/fixtures";
import { auth } from "@/lib/auth";
import { db } from "@/lib/drizzle";
import { redisClient } from "@/lib/redis";
import { adminRoutes } from "@/plugins/adminRoutes";
import { errorHandler } from "@/plugins/errorHandler";
import { protectedRoutes } from "@/plugins/protectedRoutes";
import {
  LEADERBOARD_CACHE_HOUR_KEY,
  LEADERBOARD_CACHE_SEASON_KEY,
  buildLeaderboardCacheRoundKey,
} from "@/redis/keys/leaderboard";
import { anonymizePlayerByUserId } from "@/repositories/playerRepository";
import { anonymizeUser } from "@/repositories/usersRepository";
import { publicPlayersRoutes } from "@/routes/players";
import { rankingsRoutes } from "@/routes/rankings";
import { unlockAchievements } from "@/services/achievements";
import { startGameplayPresence } from "@/services/gameplayPresenceStore";
import { refreshLeaderboardSnapshot } from "@/services/leaderboardService";
import { setSocketServer } from "@/sockets/emitter";
import { DEFAULT_AVATAR_CONFIG } from "@/utils/avatarConfig";

const NOW = new Date("2026-03-10T15:30:00.000Z");
const REAL_NAME = "Fulano Verdadeiro";
const NICKNAME = "Canhotinha10";
const EMAIL = "fulano.verdadeiro@gmail.test";
const GOOGLE_ACCOUNT_ID = "google-account-123";
const PERSONAL_DATA_PATTERN = /fulano|verdadeiro|canhotinha|google-account|203\.0\.113\.7/i;
const ROUND_CACHE_KEY = buildLeaderboardCacheRoundKey("finished-round");

let fastify: FastifyInstance;
let clubId: string;
let otherClubId: string;
let playerId: string;
let userId: string;
let cookie: string;
let otherPlayer: { playerId: string; userId: string };
let disconnectedRooms: string[];

useIntegrationServices({ now: NOW });

before(async () => {
  fastify = Fastify();
  fastify.setErrorHandler(errorHandler);
  fastify.register(protectedRoutes);
  fastify.register(adminRoutes);
  fastify.register(publicPlayersRoutes);
  fastify.register(rankingsRoutes);
  await fastify.ready();
});

after(() => fastify.close());

beforeEach(async () => {
  disconnectedRooms = [];
  setSocketServer({
    in: (roomName: string) => ({ disconnectSockets: () => disconnectedRooms.push(roomName) }),
    to: () => ({ emit: () => {} }),
  } as unknown as Server);

  clubId = await createClub("Aurora");
  otherClubId = await createClub("Boreal");
  otherPlayer = await createPlayer({ clubId });
  ({ playerId, userId } = await createPlayer({ clubId, totalStats: { autoGoal: 30 } }));
  await db
    .update(users)
    .set({ name: REAL_NAME, email: EMAIL, image: "https://images.test/fulano.png" })
    .where(eq(users.id, userId));
  await db
    .update(players)
    .set({
      name: NICKNAME,
      avatar: DEFAULT_AVATAR_CONFIG,
      coins: 500,
      chatMuteReason: "Canhotinha10 offended a player",
      chatMutedUntil: NOW,
    })
    .where(eq(players.id, playerId));
  await db.insert(accounts).values({
    userId,
    accountId: GOOGLE_ACCOUNT_ID,
    providerId: "google",
    idToken: "token-of-fulano",
  });
  cookie = await createSessionCookie(userId);
  await db.update(sessions).set({ ipAddress: "203.0.113.7" }).where(eq(sessions.userId, userId));
});

async function send(
  method: "DELETE" | "GET" | "PATCH" | "POST",
  url: string,
  senderCookie: string | null = cookie,
  payload?: object
) {
  const response = await fastify.inject({
    method,
    url,
    payload,
    headers: senderCookie ? { cookie: senderCookie } : {},
  });

  return {
    status: response.statusCode,
    text: response.body,
    body: response.body ? response.json() : null,
  };
}

async function deleteAccount() {
  const { status, text } = await send("DELETE", "/users");
  assert.equal(status, 204, text);
}

/** Every row of the database as text, by table. Better Auth renews a session each time that it is used. */
async function readWholeDatabase(): Promise<Record<string, string>> {
  const { rows: tables } = await db.execute<{ name: string }>(
    sql`select tablename as name from pg_tables where schemaname = 'public' order by tablename`
  );
  const textByTable: Record<string, string> = {};

  for (const { name } of tables) {
    const { rows } = await db.execute<{ text: string }>(
      sql`select row_to_json(t)::text as text from ${sql.identifier(name)} as t order by 1`
    );
    textByTable[name] = rows.map(({ text }) => text).join("\n");
  }

  return textByTable;
}

async function readDatabaseWithoutSessions(): Promise<Record<string, string>> {
  return { ...(await readWholeDatabase()), sessions: "" };
}

async function createPaidOrder(): Promise<string> {
  const [{ paymentOrderId }] = await db
    .insert(paymentOrders)
    .values({
      playerId,
      buyerEmail: EMAIL,
      amountCents: 499,
      orderNsu: "order-nsu",
      status: "paid",
      paidAt: NOW,
    })
    .returning({ paymentOrderId: paymentOrders.id });
  await db.insert(paymentTransactions).values({
    paymentOrderId,
    transactionNsu: "transaction-nsu",
    invoiceSlug: "invoice-slug",
    status: "needs_review",
    nextCheckAt: NOW,
  });

  return paymentOrderId;
}

async function createHistory(): Promise<void> {
  await createPaidOrder();
  await db.insert(playerSavedAvatars).values({
    playerId,
    name: "Look do Fulano",
    config: DEFAULT_AVATAR_CONFIG,
  });
  await db.insert(playerShareClaims).values([
    { playerId, instagramHandle: "canhotinha10.velho", status: "rejected", reviewedAt: NOW },
    { playerId, instagramHandle: "canhotinha10" },
  ]);
  await givePlayerItem({ playerId, itemId: await getTransferPassItemId(), quantity: 1 });
  await unlockAchievements({ unlocks: [{ playerId, achievementCode: "joined_club" }] });
  await db.insert(globalChatMessages).values({ senderPlayerId: playerId, body: "global" });
  await db.insert(clubChatMessages).values({ clubId, playerId, message: "club" });
  await db.insert(playerPrivateMessages).values({
    senderPlayerId: playerId,
    recipientPlayerId: otherPlayer.playerId,
    body: "private",
  });
  const leader = await createPlayer({ clubId: otherClubId, role: "president" });
  await db.insert(clubTransferProposals).values({
    proposerClubId: otherClubId,
    targetPlayerCurrentClubId: clubId,
    actorPlayerId: leader.playerId,
    targetPlayerId: playerId,
    transferPassItemId: await getTransferPassItemId(),
    expiresAt: NOW,
  });
}

test("nothing in the database tells who the person was, except the e-mail of the payments", async () => {
  await createHistory();
  const before = await readWholeDatabase();
  assert.match(before.users, PERSONAL_DATA_PATTERN);
  assert.match(before.player_saved_avatars, PERSONAL_DATA_PATTERN);
  assert.match(before.player_share_claims, PERSONAL_DATA_PATTERN);

  await deleteAccount();

  const afterDeletion = await readWholeDatabase();
  const tablesWithPersonalData = Object.keys(afterDeletion).filter((tableName) =>
    PERSONAL_DATA_PATTERN.test(afterDeletion[tableName])
  );
  assert.deepEqual(tablesWithPersonalData, ["payment_orders"]);

  // Only these tables lost or changed rows: the history is the same as before
  const changedTables = Object.keys(before).filter(
    (tableName) => before[tableName] !== afterDeletion[tableName]
  );
  assert.deepEqual(changedTables, [
    "accounts",
    "club_members",
    "player_saved_avatars",
    "player_share_claims",
    "players",
    "sessions",
    "users",
  ]);
  assert.equal((await readPlayerTotalStats(playerId)).autoGoal, 30);
  assert.deepEqual(await readAchievementCodes(playerId), ["joined_club"]);
  assert.equal((await db.select().from(paymentOrders)).length, 1);
  assert.equal((await db.select().from(paymentTransactions)).length, 1);

  const [user] = await db.select().from(users).where(eq(users.id, userId));
  assert.deepEqual(
    [user.name, user.email, user.image, user.hasPlayer, user.deletedAt],
    [DELETED_PLAYER_NAME, `deleted-${userId}@deleted.invalid`, null, false, NOW]
  );
  const player = await readPlayer(playerId);
  assert.deepEqual(
    [player.name, player.avatar, player.chatMuteReason, player.deletedAt],
    [DELETED_PLAYER_NAME, null, null, NOW]
  );
});

test("the same Google e-mail and the same nickname create a new account, without the old data", async () => {
  await createHistory();
  await deleteAccount();

  // What Better Auth does when Google sends the person back
  const { internalAdapter } = await auth.$context;
  assert.equal(await internalAdapter.findOAuthUser(EMAIL, GOOGLE_ACCOUNT_ID, "google"), null);
  const { user: newUser } = await internalAdapter.createOAuthUser(
    { email: EMAIL, name: REAL_NAME, emailVerified: true },
    { accountId: GOOGLE_ACCOUNT_ID, providerId: "google" }
  );
  assert.notEqual(newUser.id, userId);

  const newCookie = await createSessionCookie(newUser.id);
  const { status, body } = await send("POST", "/players", newCookie, {
    playerName: NICKNAME,
    clubId,
  });

  assert.equal(status, 201, JSON.stringify(body));
  assert.notEqual(body.player.id, playerId);
  assert.equal(body.player.coins, 0);
  assert.deepEqual((await send("GET", "/chat/private/conversations", newCookie)).body, {
    conversations: [],
  });
  assert.equal((await readPlayerTotalStats(body.player.id)).autoGoal, 0);

  // Many deleted players have the same name, and the second deletion of a person works like the first one
  assert.equal((await send("DELETE", "/users", newCookie)).status, 204);
});

test("everything that lists a deleted player hides the name, and the profile keeps the history", async () => {
  await createHistory();
  const otherCookie = await createSessionCookie(otherPlayer.userId);
  await createPlayer({ clubId, role: "president" });
  const { userId: leaderUserId } = await createPlayer({
    clubId: otherClubId,
    role: "vice_president",
  });
  const leaderCookie = await createSessionCookie(leaderUserId);
  const { userId: adminUserId } = await createPlayer();
  await db.update(users).set({ role: "admin" }).where(eq(users.id, adminUserId));
  const adminCookie = await createSessionCookie(adminUserId);
  const pages: [string, string | null][] = [
    [`/players/${playerId}/profile`, null],
    ["/chat/global", otherCookie],
    ["/chat/club", otherCookie],
    ["/chat/private/conversations", otherCookie],
    [`/chat/private/${playerId}`, otherCookie],
    [`/clubs/${otherClubId}/transfer-proposals`, leaderCookie],
    ["/admin/payments/orders", adminCookie],
    ["/admin/payments/reviews", adminCookie],
    ["/admin/chat/global", adminCookie],
    ["/admin/share-claims", adminCookie],
  ];

  for (const [url, pageCookie] of pages) {
    const { status, text } = await send("GET", url, pageCookie);
    assert.equal(status, 200, `${url} ${text}`);
    assert.ok(text.includes(NICKNAME), `${url} ${text}`);
  }

  await deleteAccount();

  for (const [url, pageCookie] of pages) {
    const { status, text } = await send("GET", url, pageCookie);
    assert.equal(status, 200, `${url} ${text}`);
    assert.doesNotMatch(text, PERSONAL_DATA_PATTERN, url);
    assert.ok(text.includes(DELETED_PLAYER_NAME), `${url} ${text}`);
  }

  const { body: profile } = await send("GET", `/players/${playerId}/profile`, null);
  assert.deepEqual(
    [profile.name, profile.isDeleted, profile.avatar, profile.club],
    [DELETED_PLAYER_NAME, true, null, null]
  );
  assert.deepEqual([profile.stats.totalGoals, profile.stats.rankingPosition], [30, null]);

  // Out of the all-time ranking, and not found by the name
  const { body: allTime } = await send("GET", "/rankings/all-time", null);
  assert.ok(
    allTime.ranking.every((entry: { player: { id: string } }) => entry.player.id !== playerId)
  );
  assert.equal((await send("GET", `/players?playerName=${NICKNAME}`, null)).status, 404);
});

test("the leaderboards in Redis forget the name and keep the goals", async () => {
  const seasonLeaderboardKey = "leaderboard:v1:season:season-id";
  await redisClient.zadd(seasonLeaderboardKey, 9, playerId, 4, otherPlayer.playerId);

  for (const cacheKey of [LEADERBOARD_CACHE_SEASON_KEY, ROUND_CACHE_KEY]) {
    await refreshLeaderboardSnapshot({ leaderboardKey: seasonLeaderboardKey, cacheKey });
    assert.ok((await redisClient.get(cacheKey))?.includes(NICKNAME));
  }

  const otherSnapshot = JSON.stringify([{ playerId: otherPlayer.playerId, goals: 1 }]);
  await redisClient.set(LEADERBOARD_CACHE_HOUR_KEY, otherSnapshot);

  await deleteAccount();

  assert.equal(await redisClient.get(LEADERBOARD_CACHE_SEASON_KEY), null);
  assert.equal(await redisClient.get(ROUND_CACHE_KEY), null);
  assert.equal(await redisClient.get(LEADERBOARD_CACHE_HOUR_KEY), otherSnapshot);

  const snapshot = await refreshLeaderboardSnapshot({
    leaderboardKey: seasonLeaderboardKey,
    cacheKey: LEADERBOARD_CACHE_SEASON_KEY,
  });
  assert.deepEqual(
    snapshot?.map(({ playerId: rankedPlayerId, goals, playerName }) => [
      rankedPlayerId,
      goals,
      playerName === DELETED_PLAYER_NAME,
    ]),
    [
      [playerId, 9, true],
      [otherPlayer.playerId, 4, false],
    ]
  );
});

test("the sockets are disconnected and the player is offline", async () => {
  await startGameplayPresence(playerId);
  await startGameplayPresence(otherPlayer.playerId);

  await deleteAccount();

  assert.deepEqual(disconnectedRooms, [`player:${playerId}`]);
  assert.deepEqual(await redisClient.zrange("gameplay:v1:online_players", 0, -1), [
    otherPlayer.playerId,
  ]);
  assert.deepEqual(await redisClient.zrange("auto_goal:v1:schedule", 0, -1), [
    otherPlayer.playerId,
  ]);
  assert.deepEqual(await redisClient.keys(`cooldown:v1:*:${playerId}`), []);
});

test("a failure of Redis does not undo the deletion", async () => {
  mock.method(console, "error", () => {});
  mock.method(redisClient, "multi", () => {
    throw new Error("Redis is not available");
  });

  await deleteAccount();

  assert.equal((await readPlayer(playerId)).name, DELETED_PLAYER_NAME);
});

test("the president and the vice-president leave the club, whose presidency can be claimed", async () => {
  for (const role of ["president", "vice_president"] as const) {
    const leader = await createPlayer({ clubId, role });
    const leaderCookie = await createSessionCookie(leader.userId);
    assert.equal((await send("DELETE", "/users", leaderCookie)).status, 204);
    assert.deepEqual(await readActiveMemberships(leader.playerId), []);

    // The history of the club stays
    const [membership] = await db
      .select()
      .from(clubMembers)
      .where(eq(clubMembers.playerId, leader.playerId));
    assert.deepEqual(
      [membership.clubId, membership.role, membership.leftAt],
      [clubId, "player", NOW]
    );
  }

  await db
    .update(players)
    .set({ vipExpiresAt: new Date("2026-04-10T15:30:00.000Z") })
    .where(eq(players.id, otherPlayer.playerId));
  const otherCookie = await createSessionCookie(otherPlayer.userId);
  const claim = await send("POST", `/clubs/${clubId}/presidency/claim`, otherCookie);

  assert.equal(claim.status, 200, claim.text);
  assert.equal((await readActiveMemberships(otherPlayer.playerId))[0].role, "president");
});

test("the account is deleted once: again it is a 401, and at the same time only one is accepted", async () => {
  const cookies = [cookie, await createSessionCookie(userId), await createSessionCookie(userId)];

  const answers = await Promise.all(
    cookies.map((sessionCookie) => send("DELETE", "/users", sessionCookie))
  );
  const statuses = answers.map(({ status }) => status);

  assert.equal(statuses.filter((status) => status === 204).length, 1, String(statuses));
  assert.ok(
    statuses.every((status) => [204, 401, 404].includes(status)),
    String(statuses)
  );

  const databaseAfterDeletion = await readDatabaseWithoutSessions();
  assert.equal((await send("DELETE", "/users")).status, 401);
  assert.deepEqual(await readDatabaseWithoutSessions(), databaseAfterDeletion);
  assert.equal((await send("GET", "/players/me")).status, 401);
});

test("a failure in the middle changes nothing", async () => {
  mock.method(console, "error", () => {});
  await createHistory();
  const databaseBefore = await readDatabaseWithoutSessions();
  // The linked accounts are the last thing that the transaction deletes
  await db.execute(sql`
    create function refuse_deletion() returns trigger language plpgsql
    as $$ begin raise exception 'refused by the test'; end $$
  `);
  await db.execute(sql`
    create trigger refuse_deletion before delete on accounts
    for each row execute function refuse_deletion()
  `);

  try {
    assert.equal((await send("DELETE", "/users")).status, 500);
  } finally {
    await db.execute(sql`drop trigger refuse_deletion on accounts`);
    await db.execute(sql`drop function refuse_deletion()`);
  }

  assert.deepEqual(await readDatabaseWithoutSessions(), databaseBefore);
  assert.deepEqual(disconnectedRooms, []);

  // Trying again works
  await deleteAccount();
});

/** Runs the request while a deletion that was not committed yet makes it wait. */
async function sendDuringDeletion(sendRequest: () => ReturnType<typeof send>) {
  return db.transaction(async (transaction) => {
    await anonymizeUser({
      db: transaction,
      userId,
      name: DELETED_PLAYER_NAME,
      email: "deleted@deleted.invalid",
      deletedAt: NOW,
    });
    await anonymizePlayerByUserId({
      db: transaction,
      userId,
      name: DELETED_PLAYER_NAME,
      deletedAt: NOW,
    });

    const answer = sendRequest();
    let isWaiting = false;

    for (let attempt = 0; attempt < 200 && !isWaiting; attempt += 1) {
      await wait(10);
      const { rows } = await transaction.execute(
        sql`select 1 from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'`
      );
      isWaiting = rows.length > 0;
    }

    assert.ok(isWaiting, "The request did not wait for the deletion");

    // In an object, because awaiting the promise here would never end
    return { answer };
  });
}

test("a rename that was waiting for the deletion does not bring a name back", async () => {
  const { answer } = await sendDuringDeletion(() =>
    send("PATCH", `/players/${playerId}`, cookie, { playerName: "Canhotinha11" })
  );

  assert.equal((await answer).status, 404);
  assert.equal((await readPlayer(playerId)).name, DELETED_PLAYER_NAME);
});

test("a creation that was waiting for the deletion does not take the nickname", async () => {
  await db.delete(players).where(eq(players.id, playerId));
  await db.update(users).set({ hasPlayer: false }).where(eq(users.id, userId));

  const { answer } = await sendDuringDeletion(() =>
    send("POST", "/players", cookie, { playerName: NICKNAME, clubId })
  );

  assert.equal((await answer).status, 401);
  assert.deepEqual(await db.select().from(players).where(eq(players.name, NICKNAME)), []);
});

test("an account without a player is deleted too", async () => {
  await db.delete(players).where(eq(players.id, playerId));
  await db.update(users).set({ hasPlayer: false }).where(eq(users.id, userId));

  await deleteAccount();

  const [user] = await db.select().from(users).where(eq(users.id, userId));
  assert.equal(user.name, DELETED_PLAYER_NAME);
  assert.deepEqual(disconnectedRooms, []);
});

test("an admin is refused, and so is who has no session", async () => {
  await db.update(users).set({ role: "admin" }).where(eq(users.id, userId));
  const databaseBefore = await readDatabaseWithoutSessions();

  assert.deepEqual(await send("DELETE", "/users"), {
    status: 403,
    text: '{"error":"Admin accounts cannot be deleted here."}',
    body: { error: "Admin accounts cannot be deleted here." },
  });
  assert.equal((await send("DELETE", "/users", null)).status, 401);
  assert.deepEqual(await readDatabaseWithoutSessions(), databaseBefore);
});
