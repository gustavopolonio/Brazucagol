import { collectPublishedMessages, useIntegrationServices } from "@/integrationTests/services";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { after, before, beforeEach, mock, test } from "node:test";
import { and, eq, isNotNull } from "drizzle-orm";
import Fastify, { type FastifyInstance } from "fastify";
import {
  playerInvites,
  playerItems,
  playerNotifications,
  players,
  storeItems,
  users,
} from "@/db/schema";
import {
  createClub,
  createPlayer,
  createSessionCookie,
  getTransferPassItemId,
  getVipItemId,
  HOUR_IN_SECONDS,
  readNotifications,
  readPlayer,
  readPlayerItemQuantity,
} from "@/integrationTests/fixtures";
import { db } from "@/lib/drizzle";
import { errorHandler } from "@/plugins/errorHandler";
import { protectedRoutes } from "@/plugins/protectedRoutes";
import { PLAYER_NOTIFICATION_CREATED_CHANNEL } from "@/redis/keys/notification";
import { registerPlayerInvite } from "@/services/playerInvites";
import { generateInviteCode } from "@/utils/inviteCode";

const NOW = new Date("2026-03-10T15:30:00.000Z");
const MAX_REWARDS = 10;

interface Inviter {
  playerId: string;
  userId: string;
  code: string;
}

let fastify: FastifyInstance;
let clubId: string;
let vipItemId: string;
let inviter: Inviter;

useIntegrationServices({ now: NOW });

before(async () => {
  fastify = Fastify();
  fastify.setErrorHandler(errorHandler);
  fastify.register(protectedRoutes);
  await fastify.ready();
});

after(() => fastify.close());

beforeEach(async () => {
  clubId = await createClub("Club");
  vipItemId = await getVipItemId(24 * HOUR_IN_SECONDS);
  inviter = await createInviter();
});

async function getInvite(userId: string) {
  const response = await fastify.inject({
    method: "GET",
    url: "/players/me/invite",
    headers: { cookie: await createSessionCookie(userId) },
  });

  return { status: response.statusCode, body: response.json() };
}

async function createAccount(
  role: "admin" | "user" = "user",
  email = `account-${crypto.randomUUID()}@throwaway.test`
): Promise<string> {
  const [{ userId }] = await db
    .insert(users)
    .values({ name: "Account", email, role })
    .returning({ userId: users.id });

  return userId;
}

async function postPlayer(userId: string, inviteCode: unknown, playerName = `P-${userId}`) {
  const response = await fastify.inject({
    method: "POST",
    url: "/players",
    payload: { playerName, clubId, inviteCode },
    headers: { cookie: await createSessionCookie(userId) },
  });

  return { status: response.statusCode, body: response.json() };
}

async function invitePlayer(inviteCode: unknown = inviter.code): Promise<string> {
  const { status, body } = await postPlayer(await createAccount(), inviteCode);
  assert.equal(status, 201, JSON.stringify(body));

  return body.player.id;
}

async function deleteAccount(userId: string) {
  const response = await fastify.inject({
    method: "DELETE",
    url: "/users",
    headers: { cookie: await createSessionCookie(userId) },
  });
  assert.equal(response.statusCode, 204, response.body);
}

async function createInviter(): Promise<Inviter> {
  const player = await createPlayer({ clubId });

  return { ...player, code: (await getInvite(player.userId)).body.code };
}

/** Sends the requests and only lets them write after all of them passed the checks of the route. */
async function postAtTheSameTime(sendRequests: Array<() => ReturnType<typeof postPlayer>>) {
  let startWriting = () => {};
  const allPassedTheChecks = new Promise<void>((resolve) => {
    startWriting = resolve;
  });
  const runTransaction = db.transaction.bind(db);
  let waitingRequestsCount = 0;
  const transactionMock = mock.method(db, "transaction", (async (...transactionArguments) => {
    waitingRequestsCount += 1;

    if (waitingRequestsCount === sendRequests.length) {
      startWriting();
    }

    await allPassedTheChecks;
    return runTransaction(...transactionArguments);
  }) as typeof db.transaction);

  const answers = await Promise.all(sendRequests.map((sendRequest) => sendRequest()));
  transactionMock.mock.restore();

  return answers;
}

async function giveRewardsBefore(rewardsCount: number) {
  for (let rewardIndex = 0; rewardIndex < rewardsCount; rewardIndex += 1) {
    await invitePlayer();
  }
}

async function readRewardNotifications(playerId: string) {
  return (await readNotifications(playerId)).filter(({ type }) => type === "vip_received");
}

// The VIPs, the notifications and the counts always tell the same number of rewards
async function assertInvites(
  { invitedCount, rewardedCount }: { invitedCount: number; rewardedCount: number },
  { playerId, userId, code }: Inviter = inviter
) {
  const [rewardedInvites, vipQuantity, notifications, invite] = await Promise.all([
    db
      .select()
      .from(playerInvites)
      .where(and(eq(playerInvites.inviterPlayerId, playerId), isNotNull(playerInvites.rewardedAt))),
    readPlayerItemQuantity(playerId, vipItemId),
    readRewardNotifications(playerId),
    getInvite(userId),
  ]);

  assert.deepEqual(invite, {
    status: 200,
    body: { code, invitedCount, rewardedCount, maxRewards: MAX_REWARDS },
  });
  assert.equal(rewardedInvites.length, rewardedCount);
  assert.equal(vipQuantity, rewardedCount);
  assert.equal(notifications.length, rewardedCount);
}

// Nobody was invited nor got anything
async function assertNothingGiven() {
  assert.deepEqual(await db.select().from(playerInvites), []);
  assert.deepEqual(
    await db.select().from(playerNotifications).where(eq(playerNotifications.type, "vip_received")),
    []
  );
  assert.deepEqual(
    await db.select().from(playerItems).where(eq(playerItems.itemId, vipItemId)),
    []
  );
}

test("each player has one code, also when it is asked for many times at the same time", async () => {
  const { userId } = await createPlayer({ clubId });
  const answers = await Promise.all(Array.from({ length: 8 }, () => getInvite(userId)));
  const codes = new Set(answers.map(({ body }) => body.code));

  assert.equal(codes.size, 1);
  assert.match(answers[0].body.code, /^[2-9A-HJ-NP-Z]{12}$/);
  assert.notEqual(answers[0].body.code, inviter.code);
  assert.deepEqual((await getInvite(userId)).body, answers[0].body);
  await assertInvites({ invitedCount: 0, rewardedCount: 0 });
});

test("the code needs a session with a player, and is not of admins", async () => {
  const anonymousAnswer = await fastify.inject({ method: "GET", url: "/players/me/invite" });
  assert.equal(anonymousAnswer.statusCode, 401);

  assert.deepEqual(await getInvite(await createAccount()), {
    status: 404,
    body: { error: "Player not found." },
  });
  assert.equal((await getInvite(await createAccount("admin"))).status, 403);
});

test("the inviter gets a VIP of 24 hours that never expires, and the invited player gets nothing", async () => {
  let invitedPlayerId = "";
  const messages = await collectPublishedMessages(PLAYER_NOTIFICATION_CREATED_CHANNEL, async () => {
    invitedPlayerId = await invitePlayer();
  });

  await assertInvites({ invitedCount: 1, rewardedCount: 1 });
  assert.deepEqual(
    await db
      .select({
        itemId: playerItems.itemId,
        quantity: playerItems.quantity,
        expiresAt: playerItems.expiresAt,
        expiresAfterSeasonId: playerItems.expiresAfterSeasonId,
      })
      .from(playerItems)
      .where(eq(playerItems.playerId, inviter.playerId)),
    [{ itemId: vipItemId, quantity: 1, expiresAt: null, expiresAfterSeasonId: null }]
  );

  const [notification] = await readRewardNotifications(inviter.playerId);
  assert.deepEqual(notification.payload, {
    itemId: vipItemId,
    quantity: 1,
    lots: [{ quantity: 1, expiresAt: null, expiryType: "never" }],
    vipDurationSeconds: 24 * HOUR_IN_SECONDS,
    reason: "invite_reward",
  });
  const inviterMessages = messages.filter(
    (message) => (message as { playerId: string }).playerId === inviter.playerId
  );
  assert.deepEqual(
    inviterMessages.map((message) => (message as { notification: { id: string } }).notification.id),
    [notification.id]
  );

  // Only the free transfer pass that every new player gets
  assert.deepEqual(
    await db
      .select({ itemId: playerItems.itemId, quantity: playerItems.quantity })
      .from(playerItems)
      .where(eq(playerItems.playerId, invitedPlayerId)),
    [{ itemId: await getTransferPassItemId(), quantity: 1 }]
  );
  assert.deepEqual(await readRewardNotifications(invitedPlayerId), []);
});

test("the invites after the 10th reward are recorded without a reward, and the player is created", async () => {
  await giveRewardsBefore(MAX_REWARDS);
  await assertInvites({ invitedCount: 10, rewardedCount: 10 });

  await invitePlayer();
  await invitePlayer();
  await assertInvites({ invitedCount: 12, rewardedCount: 10 });

  // The limit is of each player
  const otherInviter = await createInviter();
  await invitePlayer(otherInviter.code);
  await assertInvites({ invitedCount: 1, rewardedCount: 1 }, otherInviter);
});

test("players created at the same time with one code never pass the limit", async () => {
  await giveRewardsBefore(8);
  const userIds = await Promise.all(Array.from({ length: 8 }, () => createAccount()));

  const answers = await postAtTheSameTime(
    userIds.map((userId) => () => postPlayer(userId, inviter.code))
  );

  assert.deepEqual(
    answers.map(({ status }) => status),
    userIds.map(() => 201)
  );
  await assertInvites({ invitedCount: 16, rewardedCount: 10 });
});

test("many players created at once with one code get exactly 10 rewards", async () => {
  const userIds = await Promise.all(Array.from({ length: 30 }, () => createAccount()));

  await Promise.all(userIds.map((userId) => postPlayer(userId, inviter.code)));

  await assertInvites({ invitedCount: 30, rewardedCount: 10 });
});

test("the same creation sent twice at the same time gives one reward", async () => {
  const userId = await createAccount();
  const sendRequest = () => postPlayer(userId, inviter.code);

  const answers = await postAtTheSameTime([sendRequest, sendRequest]);

  assert.deepEqual(answers.map(({ status }) => status).sort(), [201, 409]);
  await assertInvites({ invitedCount: 1, rewardedCount: 1 });

  assert.equal((await sendRequest()).status, 409);
  await assertInvites({ invitedCount: 1, rewardedCount: 1 });
});

test("a creation that is refused gives nothing", async () => {
  const { name } = await readPlayer(inviter.playerId);

  assert.equal((await postPlayer(await createAccount(), inviter.code, name)).status, 409);
  await assertNothingGiven();
});

test("a creation that fails after the reward undoes it, and the next try gives it once", async () => {
  const userId = await createAccount();
  const runTransaction = db.transaction.bind(db);
  const transactionMock = mock.method(db, "transaction", (async (callback) =>
    runTransaction(async (transaction) => {
      await callback(transaction);
      throw new Error("The commit failed.");
    })) as typeof db.transaction);

  assert.equal((await postPlayer(userId, inviter.code)).status, 500);
  transactionMock.mock.restore();
  await assertNothingGiven();

  assert.equal((await postPlayer(userId, inviter.code)).status, 201);
  await assertInvites({ invitedCount: 1, rewardedCount: 1 });
});

test("an account that is deleted and created again gives no second reward, to anybody", async () => {
  const email = "friend@throwaway.test";
  const otherInviter = await createInviter();
  const userId = await createAccount("user", email);
  assert.equal((await postPlayer(userId, inviter.code)).status, 201);
  await assertInvites({ invitedCount: 1, rewardedCount: 1 });

  await deleteAccount(userId);

  // The same inviter, another one, and the same e-mail written in another way
  for (const [sameEmail, code] of [
    [email, inviter.code],
    [email, otherInviter.code],
    ["Friend@Throwaway.TEST", otherInviter.code],
  ]) {
    const newUserId = await createAccount("user", sameEmail);
    assert.equal((await postPlayer(newUserId, code)).status, 201);
    assert.equal((await getInvite(newUserId)).status, 200);
    await deleteAccount(newUserId);

    await assertInvites({ invitedCount: 1, rewardedCount: 1 });
    await assertInvites({ invitedCount: 0, rewardedCount: 0 }, otherInviter);
  }

  // Another e-mail still gives a reward to both
  await invitePlayer(inviter.code);
  await invitePlayer(otherInviter.code);
  await assertInvites({ invitedCount: 2, rewardedCount: 2 });
  await assertInvites({ invitedCount: 1, rewardedCount: 1 }, otherInviter);
});

test("an e-mail invited after the 10th reward gives nothing to another inviter later", async () => {
  await giveRewardsBefore(MAX_REWARDS);
  const otherInviter = await createInviter();
  const userId = await createAccount("user", "late@throwaway.test");
  await postPlayer(userId, inviter.code);
  await deleteAccount(userId);

  const newUserId = await createAccount("user", "late@throwaway.test");
  assert.equal((await postPlayer(newUserId, otherInviter.code)).status, 201);

  await assertInvites({ invitedCount: 11, rewardedCount: 10 });
  await assertInvites({ invitedCount: 0, rewardedCount: 0 }, otherInviter);
});

test("creations at the same time with the same e-mail give one reward, with one inviter or two", async () => {
  const otherInviter = await createInviter();

  // The index of the users tells the upper case apart, so both accounts can exist
  for (const [name, codes] of [
    ["one", [inviter.code, inviter.code]],
    ["two", [inviter.code, otherInviter.code]],
  ] as const) {
    const userIds = [
      await createAccount("user", `${name}@throwaway.test`),
      await createAccount("user", `${name.toUpperCase()}@throwaway.test`),
    ];

    const answers = await postAtTheSameTime(
      userIds.map((userId, index) => () => postPlayer(userId, codes[index]))
    );
    assert.deepEqual(
      answers.map(({ status }) => status),
      [201, 201]
    );
  }

  const invites = await db.select().from(playerInvites);
  assert.equal(invites.length, 2);
  assert.equal(new Set(invites.map((invite) => invite.invitedEmailFingerprint)).size, 2);
  const otherCount = invites.filter(
    (invite) => invite.inviterPlayerId === otherInviter.playerId
  ).length;
  await assertInvites({ invitedCount: 2 - otherCount, rewardedCount: 2 - otherCount });
  await assertInvites({ invitedCount: otherCount, rewardedCount: otherCount }, otherInviter);
});

test("the e-mail is not stored with the invite", async () => {
  const userId = await createAccount("user", "secret@throwaway.test");
  await postPlayer(userId, inviter.code);

  const [invite] = await db.select().from(playerInvites);
  assert.match(invite.invitedEmailFingerprint ?? "", /^[0-9a-f]{64}$/);
  assert.doesNotMatch(JSON.stringify(invite), /secret|@/);
});

test("an unknown or malformed code is ignored", async () => {
  const wrongCodes = [
    generateInviteCode(),
    inviter.code.toLowerCase(),
    ` ${inviter.code}`,
    `${inviter.code}\u0000`,
    "",
    "'; drop table players; --",
    "A".repeat(10_000),
    null,
    12,
    true,
    [inviter.code],
    { code: inviter.code },
  ];

  for (const wrongCode of wrongCodes) {
    await invitePlayer(wrongCode);
  }

  await assertNothingGiven();
});

test("nobody invites themselves", async () => {
  // The account that already has a player does not get another one
  assert.equal((await postPlayer(inviter.userId, inviter.code)).status, 409);
  await assertNothingGiven();

  // Not even if the creation got as far as the invite
  const notification = await db.transaction((transaction) =>
    registerPlayerInvite({
      transaction,
      inviteCode: inviter.code,
      invitedPlayerId: inviter.playerId,
      invitedUserId: inviter.userId,
      invitedUserEmail: "inviter@throwaway.test",
    })
  );
  assert.equal(notification, null);
  await assertNothingGiven();
});

test("the code of a deleted player is ignored", async () => {
  await db.update(players).set({ deletedAt: NOW }).where(eq(players.id, inviter.playerId));

  await invitePlayer();

  await assertNothingGiven();
  assert.equal((await getInvite(inviter.userId)).status, 404);
});

test("an admin cannot be invited", async () => {
  assert.equal((await postPlayer(await createAccount("admin"), inviter.code)).status, 403);

  await assertNothingGiven();
});

test("an invited player that is erased still counts for the limit", async () => {
  const invitedPlayerId = await invitePlayer();
  await db.delete(players).where(eq(players.id, invitedPlayerId));

  await assertInvites({ invitedCount: 1, rewardedCount: 1 });
});

test("without the VIP item in the store the player is created and the invite is recorded", async () => {
  const consoleError = mock.method(console, "error", () => {});
  await db.delete(storeItems).where(eq(storeItems.id, vipItemId));

  await invitePlayer();

  assert.equal(consoleError.mock.callCount(), 1);
  await assertInvites({ invitedCount: 1, rewardedCount: 0 });
});
