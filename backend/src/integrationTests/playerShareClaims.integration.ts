import { collectPublishedMessages, useIntegrationServices } from "@/integrationTests/services";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { after, before, beforeEach, mock, test } from "node:test";
import { asc, eq } from "drizzle-orm";
import Fastify, { type FastifyInstance } from "fastify";
import { DELETED_PLAYER_NAME, getDeletedPlayerInstagramHandle } from "@/config/deletedPlayer";
import {
  playerItems,
  playerNotifications,
  players,
  playerShareClaims,
  storeItems,
  users,
} from "@/db/schema";
import {
  createPlayer,
  createSessionCookie,
  getVipItemId,
  HOUR_IN_SECONDS,
  readNotifications,
  readPlayer,
  readPlayerItemQuantity,
} from "@/integrationTests/fixtures";
import { db } from "@/lib/drizzle";
import { redisClient } from "@/lib/redis";
import { adminRoutes } from "@/plugins/adminRoutes";
import { errorHandler } from "@/plugins/errorHandler";
import { protectedRoutes } from "@/plugins/protectedRoutes";
import { PLAYER_NOTIFICATION_CREATED_CHANNEL } from "@/redis/keys/notification";
import { getPlayerVipForUpdate } from "@/repositories/playerRepository";
import { reviewPendingShareClaim } from "@/repositories/playerShareClaimsRepository";

const NOW = new Date("2026-03-10T15:30:00.000Z");

interface TestPlayer {
  playerId: string;
  cookie: string;
}

let fastify: FastifyInstance;
let vipItemId: string;
let adminUserId: string;
let adminCookie: string;
let player: TestPlayer;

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
  vipItemId = await getVipItemId(24 * HOUR_IN_SECONDS);
  adminUserId = await createAdmin();
  adminCookie = await createSessionCookie(adminUserId);
  player = await createTestPlayer();
});

async function createAdmin(): Promise<string> {
  const [admin] = await db
    .insert(users)
    .values({ name: "Admin", email: `${crypto.randomUUID()}@throwaway.test`, role: "admin" })
    .returning({ id: users.id });

  return admin.id;
}

async function createTestPlayer(): Promise<TestPlayer> {
  const { playerId, userId } = await createPlayer();

  return { playerId, cookie: await createSessionCookie(userId) };
}

async function send(
  method: "DELETE" | "GET" | "POST",
  url: string,
  cookie?: string,
  payload?: object
) {
  const response = await fastify.inject({
    method,
    url,
    payload,
    headers: cookie ? { cookie } : {},
  });

  return { status: response.statusCode, body: response.body ? response.json() : null };
}

const sendClaim = (instagramHandle: unknown, { cookie } = player) =>
  send("POST", "/players/me/share-claims", cookie, { instagramHandle });
const getClaim = async ({ cookie } = player) =>
  (await send("GET", "/players/me/share-claims", cookie)).body.claim;
const approve = (claimId: string, cookie = adminCookie) =>
  send("POST", `/admin/share-claims/${claimId}/approve`, cookie);
const reject = (claimId: string, reason: unknown = "Não encontramos o Story.") =>
  send("POST", `/admin/share-claims/${claimId}/reject`, adminCookie, { reason });
const listClaims = async (query = "") =>
  (await send("GET", `/admin/share-claims${query}`, adminCookie)).body;

const deleteAccount = ({ cookie } = player) => send("DELETE", "/users", cookie);

async function createClaim(instagramHandle = "craque", claimPlayer = player): Promise<string> {
  const { status, body } = await sendClaim(instagramHandle, claimPlayer);
  assert.equal(status, 201, JSON.stringify(body));

  return body.claim.id;
}

async function readClaim(claimId: string) {
  const [claim] = await db
    .select()
    .from(playerShareClaims)
    .where(eq(playerShareClaims.id, claimId));

  return claim;
}

// The answer does not wait for the message. Redis answers the commands of one connection in order, so what was
// published before this one was already delivered.
async function waitForPublishing() {
  await redisClient.ping();
}

// The VIP and the notification always tell the same number of rewards
async function assertRewards(count: number, { playerId } = player) {
  assert.equal(await readPlayerItemQuantity(playerId, vipItemId), count);
  assert.equal((await readNotifications(playerId)).length, count);
}

function assertRefusal(answer: Awaited<ReturnType<typeof send>>, status: number, code: string) {
  assert.deepEqual([answer.status, answer.body.error], [status, code]);
}

function countStatuses(answers: Array<{ status: number }>, status: number): number {
  return answers.filter((answer) => answer.status === status).length;
}

test("a claim is sent with or without the @, and the player sees its status", async () => {
  assert.equal(await getClaim(), null);

  const { status, body } = await sendClaim(" @Craque_10.gol ");
  assert.equal(status, 201);
  assert.deepEqual(Object.keys(body.claim).sort(), [
    "createdAt",
    "id",
    "instagramHandle",
    "network",
    "rejectReason",
    "reviewedAt",
    "status",
  ]);
  assert.equal(body.claim.instagramHandle, "Craque_10.gol");
  assert.equal(body.claim.network, "instagram");
  assert.equal(body.claim.status, "pending");
  assert.deepEqual(await getClaim(), body.claim);
  await assertRewards(0);
});

test("an Instagram account that cannot exist is refused", async () => {
  for (const instagramHandle of [
    "",
    "@",
    "@@craque",
    "craque gol",
    "craque\n@outro",
    "craqué",
    "instagram.com/craque",
    "a".repeat(31),
    null,
    10,
  ]) {
    assert.equal((await sendClaim(instagramHandle)).status, 400, String(instagramHandle));
  }

  assert.equal((await sendClaim("a".repeat(30))).status, 201);
});

test("only a player sends a claim, and only an admin reviews it", async () => {
  const claimId = await createClaim();
  const [{ id: userIdWithoutPlayer }] = await db
    .insert(users)
    .values({ name: "User", email: "without-player@throwaway.test" })
    .returning({ id: users.id });
  const cookieWithoutPlayer = await createSessionCookie(userIdWithoutPlayer);

  for (const method of ["GET", "POST"] as const) {
    const payload = method === "POST" ? { instagramHandle: "other" } : undefined;
    const sendAs = (cookie?: string) => send(method, "/players/me/share-claims", cookie, payload);
    assert.equal((await sendAs()).status, 401);
    assert.equal((await sendAs(adminCookie)).status, 403);
    assertRefusal(await sendAs(cookieWithoutPlayer), 404, "player_not_found");
  }

  for (const [method, url, payload] of [
    ["GET", "/admin/share-claims"],
    ["POST", `/admin/share-claims/${claimId}/approve`],
    ["POST", `/admin/share-claims/${claimId}/reject`, { reason: "No" }],
  ] as const) {
    assert.equal((await send(method, url, undefined, payload)).status, 401);
    assert.equal((await send(method, url, player.cookie, payload)).status, 403);
  }

  assert.equal((await getClaim()).status, "pending");
  await assertRewards(0);
});

test("an approval gives one VIP of 24 hours that never expires, tells the player and records the admin", async () => {
  const claimId = await createClaim();
  const messages = await collectPublishedMessages(PLAYER_NOTIFICATION_CREATED_CHANNEL, async () => {
    assert.deepEqual(await approve(claimId), { status: 200, body: { isRepeated: false } });
    await waitForPublishing();
  });

  assert.deepEqual(
    await db
      .select({
        itemId: playerItems.itemId,
        quantity: playerItems.quantity,
        expiresAt: playerItems.expiresAt,
        expiresAfterSeasonId: playerItems.expiresAfterSeasonId,
      })
      .from(playerItems)
      .where(eq(playerItems.playerId, player.playerId)),
    [{ itemId: vipItemId, quantity: 1, expiresAt: null, expiresAfterSeasonId: null }]
  );
  const notifications = await readNotifications(player.playerId);
  assert.deepEqual(
    notifications.map(({ type, payload }) => ({ type, payload })),
    [
      {
        type: "vip_received",
        payload: {
          itemId: vipItemId,
          quantity: 1,
          lots: [{ quantity: 1, expiresAt: null, expiryType: "never" }],
          vipDurationSeconds: 24 * HOUR_IN_SECONDS,
          reason: "share_reward",
        },
      },
    ]
  );
  assert.deepEqual(
    messages.map((message) => {
      const { playerId, notification } = message as {
        playerId: string;
        notification: { id: string };
      };
      return [playerId, notification.id];
    }),
    [[player.playerId, notifications[0].id]]
  );

  const claim = await readClaim(claimId);
  assert.deepEqual(
    [claim.status, claim.reviewedBy, claim.reviewedAt, claim.rejectReason],
    ["approved", adminUserId, NOW, null]
  );
  const playerClaim = await getClaim();
  assert.equal(playerClaim.status, "approved");
  assert.doesNotMatch(JSON.stringify(playerClaim), new RegExp(adminUserId));
});

test("many approvals of one claim at the same time give one reward", async () => {
  const claimId = await createClaim();
  const otherAdminCookie = await createSessionCookie(await createAdmin());

  const answers = await Promise.all(
    Array.from({ length: 12 }, (_, index) =>
      approve(claimId, index % 2 === 0 ? adminCookie : otherAdminCookie)
    )
  );

  assert.equal(countStatuses(answers, 200), 12);
  assert.equal(answers.filter(({ body }) => !body.isRepeated).length, 1);
  await assertRewards(1);

  assert.deepEqual(await approve(claimId), { status: 200, body: { isRepeated: true } });
  await assertRewards(1);
});

test("a second approval that starts before the first one commits waits for it, and gives nothing", async () => {
  const claimId = await createClaim();
  const [firstApproval, secondApproval] = await sendBeforeCommit(
    () => approve(claimId),
    () => approve(claimId)
  );

  assert.deepEqual(firstApproval.body, { isRepeated: false });
  assert.deepEqual(secondApproval.body, { isRepeated: true });
  await assertRewards(1);
});

type SendRequest = () => ReturnType<typeof send>;

/** Sends the second request when the first one did everything except the commit, which waits until the second is stopped. */
async function sendBeforeCommit(sendFirst: SendRequest, sendSecond: SendRequest) {
  const runTransaction = db.transaction.bind(db);
  let allowCommit = () => {};
  let tellReadyToCommit = () => {};
  const isAllowedToCommit = new Promise<void>((resolve) => (allowCommit = resolve));
  const isReadyToCommit = new Promise<void>((resolve) => (tellReadyToCommit = resolve));
  const transactionMock = mock.method(db, "transaction", (async (callback) =>
    runTransaction(async (transaction) => {
      const result = await callback(transaction);
      tellReadyToCommit();
      await isAllowedToCommit;
      return result;
    })) as typeof db.transaction);

  const firstAnswer = sendFirst();
  await isReadyToCommit;
  transactionMock.mock.restore();
  const secondAnswer = sendSecond();
  await waitUntilBlocked(secondAnswer);
  allowCommit();

  return Promise.all([firstAnswer, secondAnswer]);
}

/** The request is really stopped by a lock of another transaction. */
async function waitUntilBlocked(answer: ReturnType<typeof send>): Promise<void> {
  let isFinished = false;
  void answer.finally(() => (isFinished = true));

  while (!(await hasBlockedQuery())) {
    assert.equal(isFinished, false);
  }
}

async function hasBlockedQuery(): Promise<boolean> {
  const { rows } = await db.execute(
    "select 1 from pg_stat_activity where cardinality(pg_blocking_pids(pid)) > 0"
  );

  return rows.length > 0;
}

test("an approval and a rejection at the same time: only one of them counts", async () => {
  for (let round = 0; round < 6; round += 1) {
    const roundPlayer = await createTestPlayer();
    const claimId = await createClaim(`round_${round}`, roundPlayer);
    const requests = [() => approve(claimId), () => reject(claimId)];
    const answers = await Promise.all(
      (round % 2 === 0 ? requests : requests.reverse()).map((sendRequest) => sendRequest())
    );
    const { status } = await readClaim(claimId);

    assert.equal(countStatuses(answers, 409), 1);
    await assertRewards(status === "approved" ? 1 : 0, roundPlayer);
  }
});

test("a rejected claim is not approved, and an approved one is not rejected", async () => {
  const rejectedClaimId = await createClaim();
  assert.equal((await reject(rejectedClaimId)).status, 204);
  assertRefusal(await approve(rejectedClaimId), 409, "share_claim_not_pending");
  assertRefusal(await reject(rejectedClaimId, "Outro"), 409, "share_claim_not_pending");
  assert.equal((await readClaim(rejectedClaimId)).rejectReason, "Não encontramos o Story.");
  await assertRewards(0);

  const approvedClaimId = await createClaim();
  await approve(approvedClaimId);
  assertRefusal(await reject(approvedClaimId), 409, "share_claim_not_pending");
  assert.equal((await readClaim(approvedClaimId)).status, "approved");
  await assertRewards(1);
});

test("the player reads why the claim was rejected, and can send another one", async () => {
  const claimId = await createClaim("wrong_name");
  await reject(claimId, " O perfil é privado. ");
  const rejectedClaim = await getClaim();
  assert.deepEqual(
    [rejectedClaim.id, rejectedClaim.status, rejectedClaim.rejectReason],
    [claimId, "rejected", "O perfil é privado."]
  );

  const newClaimId = await createClaim("right_name");
  assert.deepEqual([(await getClaim()).id, (await getClaim()).status], [newClaimId, "pending"]);
  await approve(newClaimId);
  assert.equal((await getClaim()).id, newClaimId);
  await assertRewards(1);
});

test("the reason is required, in one line", async () => {
  const claimId = await createClaim();

  for (const reason of [null, "", "   ", "a\nb", "a".repeat(301)]) {
    assert.equal((await reject(claimId, reason)).status, 400);
  }

  const answer = await send("POST", `/admin/share-claims/${claimId}/reject`, adminCookie, {});
  assert.equal(answer.status, 400);

  assert.equal((await getClaim()).status, "pending");
});

test("an unknown claim is a 404, and an id that is not one is a 400", async () => {
  assertRefusal(await approve(crypto.randomUUID()), 404, "share_claim_not_found");
  assertRefusal(await reject(crypto.randomUUID()), 404, "share_claim_not_found");
  assert.equal((await approve("claim")).status, 400);
  assert.equal((await reject("claim")).status, 400);
});

test("a player has one claim at a time, and none after the reward", async () => {
  const answers = await Promise.all(
    Array.from({ length: 8 }, (_, index) => sendClaim(`craque_${index}`))
  );
  assert.equal(countStatuses(answers, 201), 1);
  assert.equal(countStatuses(answers, 409), 7);
  assertRefusal(await sendClaim("another"), 409, "share_claim_already_pending");

  await approve((await getClaim()).id);
  assertRefusal(await sendClaim("another"), 409, "share_claim_already_approved");
  assert.equal((await db.select().from(playerShareClaims)).length, 1);
});

test("claims sent while the approval runs never create a second one", async () => {
  const claimId = await createClaim();

  const [approval, ...answers] = await Promise.all([
    approve(claimId),
    ...Array.from({ length: 6 }, (_, index) => sendClaim(`craque_${index}`)),
  ]);

  assert.equal(approval.status, 200);
  assert.equal(countStatuses(answers, 409), 6);
  await assertRewards(1);
});

test("an Instagram account is in the claim of only one player, in any case", async () => {
  const otherPlayers = await Promise.all(Array.from({ length: 5 }, createTestPlayer));
  const answers = await Promise.all(
    otherPlayers.map((otherPlayer, index) =>
      sendClaim(index % 2 === 0 ? "Craque" : "cRAQUE", otherPlayer)
    )
  );
  assert.equal(countStatuses(answers, 201), 1);
  assert.equal(countStatuses(answers, 409), 4);

  // The pending one and then the approved one
  assertRefusal(await sendClaim("craque"), 409, "instagram_handle_in_use");
  const { claims } = await listClaims();
  await approve(claims[0].id);
  assertRefusal(await sendClaim("craque"), 409, "instagram_handle_in_use");
  assert.equal(await getClaim(), null);
});

test("the Instagram account of a rejected claim is free", async () => {
  await reject(await createClaim("craque"));
  await createClaim("Craque", await createTestPlayer());

  assertRefusal(await sendClaim("craque"), 409, "instagram_handle_in_use");
});

test("without the VIP item in the store nothing changes, and the admin can try again", async () => {
  const claimId = await createClaim();
  const [vipItem] = await db.select().from(storeItems).where(eq(storeItems.id, vipItemId));
  await db.delete(storeItems).where(eq(storeItems.id, vipItemId));
  const consoleError = mock.method(console, "error", () => {});

  assertRefusal(await approve(claimId), 409, "share_reward_item_missing");
  assert.equal(consoleError.mock.callCount(), 1);
  const claim = await readClaim(claimId);
  assert.deepEqual([claim.status, claim.reviewedBy, claim.reviewedAt], ["pending", null, null]);
  await assertRewards(0);

  await db.insert(storeItems).values(vipItem);
  assert.deepEqual((await approve(claimId)).body, { isRepeated: false });
  await assertRewards(1);
});

test("an approval that fails after the reward undoes it, and is not told to the player", async () => {
  const claimId = await createClaim();
  const runTransaction = db.transaction.bind(db);
  const transactionMock = mock.method(db, "transaction", (async (callback) =>
    runTransaction(async (transaction) => {
      await callback(transaction);
      throw new Error("The commit failed.");
    })) as typeof db.transaction);

  const messages = await collectPublishedMessages(PLAYER_NOTIFICATION_CREATED_CHANNEL, async () => {
    assert.equal((await approve(claimId)).status, 500);
    await waitForPublishing();
  });
  transactionMock.mock.restore();

  assert.deepEqual(messages, []);
  assert.equal((await readClaim(claimId)).status, "pending");
  assert.deepEqual(await db.select().from(playerNotifications), []);
  await assertRewards(0);
  await approve(claimId);
  await assertRewards(1);
});

/** From the oldest one, without what an update always changes. */
async function readPlayerClaims({ playerId } = player) {
  return db
    .select({
      instagramHandle: playerShareClaims.instagramHandle,
      status: playerShareClaims.status,
      rejectReason: playerShareClaims.rejectReason,
      reviewedBy: playerShareClaims.reviewedBy,
      reviewedAt: playerShareClaims.reviewedAt,
      createdAt: playerShareClaims.createdAt,
    })
    .from(playerShareClaims)
    .where(eq(playerShareClaims.playerId, playerId))
    .orderBy(asc(playerShareClaims.createdAt));
}

async function assertClosedByDeletion(claimPlayer = player) {
  const [claim, ...otherClaims] = await readPlayerClaims(claimPlayer);
  assert.deepEqual(otherClaims, []);
  assert.deepEqual(claim, {
    instagramHandle: getDeletedPlayerInstagramHandle(claimPlayer.playerId),
    status: "rejected",
    rejectReason: "account deleted",
    reviewedBy: null,
    reviewedAt: NOW,
    createdAt: claim.createdAt,
  });
  await assertRewards(0, claimPlayer);
}

test("the deletion of the account closes the pending claim, which never pays", async () => {
  const claimId = await createClaim();
  assert.equal((await deleteAccount()).status, 204);

  await assertClosedByDeletion();
  assertRefusal(await approve(claimId), 409, "share_claim_not_pending");
  assertRefusal(await reject(claimId), 409, "share_claim_not_pending");
  await assertClosedByDeletion();
  assert.equal((await listClaims("?status=pending")).total, 0);
  const { claims } = await listClaims();
  assert.deepEqual(claims[0].player, {
    id: player.playerId,
    name: DELETED_PLAYER_NAME,
    isDeleted: true,
  });
});

test("the deletion of the account only takes the Instagram account out of the reviewed claims", async () => {
  await reject(await createClaim("wrong_name"), "Perfil privado");
  await approve(await createClaim("right_name"));
  const claimsBefore = await readPlayerClaims();
  assert.deepEqual(
    claimsBefore.map(({ status }) => status),
    ["rejected", "approved"]
  );
  const otherPlayer = await createTestPlayer();
  await createClaim("other_name", otherPlayer);
  mock.timers.tick(1000);

  assert.equal((await deleteAccount()).status, 204);

  const instagramHandle = getDeletedPlayerInstagramHandle(player.playerId);
  assert.deepEqual(
    await readPlayerClaims(),
    claimsBefore.map((claim) => ({ ...claim, instagramHandle }))
  );
  await assertRewards(1);
  assert.equal((await getClaim(otherPlayer)).instagramHandle, "other_name");
});

test("the Instagram account of a deleted player is free, again and again", async () => {
  for (const [instagramHandle, isApproved] of [
    ["Craque", false],
    ["craque", true],
    ["CRAQUE", true],
  ] as const) {
    const roundPlayer = await createTestPlayer();
    const claimId = await createClaim(instagramHandle, roundPlayer);

    if (isApproved) {
      assert.equal((await approve(claimId)).status, 200);
    }

    assertRefusal(await sendClaim("craque"), 409, "instagram_handle_in_use");
    assert.equal((await deleteAccount(roundPlayer)).status, 204);
  }

  await approve(await createClaim("craque"));
  await assertRewards(1);
});

test("an approval and the deletion of the account at the same time: paid before it, or closed and not paid", async () => {
  for (let round = 0; round < 20; round += 1) {
    const roundPlayer = await createTestPlayer();
    const claimId = await createClaim("craque", roundPlayer);
    const requests = [() => approve(claimId), () => deleteAccount(roundPlayer)];
    const answers = await Promise.all(
      (round % 2 === 0 ? requests : requests.reverse()).map((sendRequest) => sendRequest())
    );
    const [approval, deletion] = round % 2 === 0 ? answers : answers.reverse();
    assert.equal(deletion.status, 204);

    if (approval.status === 200) {
      const [{ status, instagramHandle }] = await readPlayerClaims(roundPlayer);
      assert.equal(status, "approved");
      assert.equal(instagramHandle, getDeletedPlayerInstagramHandle(roundPlayer.playerId));
      await assertRewards(1, roundPlayer);
    } else {
      assertRefusal(approval, 409, "share_claim_not_pending");
      await assertClosedByDeletion(roundPlayer);
    }
  }
});

test("a deletion that waits for the approval keeps the reward and takes the Instagram account out", async () => {
  const claimId = await createClaim();
  const [approval, deletion] = await sendBeforeCommit(
    () => approve(claimId),
    () => deleteAccount()
  );

  assert.deepEqual([approval.status, deletion.status], [200, 204]);
  const claim = await readClaim(claimId);
  assert.deepEqual(
    [claim.status, claim.reviewedBy, claim.rejectReason, claim.instagramHandle],
    ["approved", adminUserId, null, getDeletedPlayerInstagramHandle(player.playerId)]
  );
  await assertRewards(1);
});

test("an approval that waits for the deletion gives nothing", async () => {
  const claimId = await createClaim();
  const [deletion, approval] = await sendBeforeCommit(
    () => deleteAccount(),
    () => approve(claimId)
  );

  assert.equal(deletion.status, 204);
  assertRefusal(approval, 409, "share_claim_not_pending");
  await assertClosedByDeletion();
});

test("a deletion that waits for a claim has not locked the player, which the approval locks next", async () => {
  const claimId = await createClaim();

  // The two locks of an approval, with the deletion between them
  const { deletion } = await db.transaction(async (transaction) => {
    await reviewPendingShareClaim({
      db: transaction,
      shareClaimId: claimId,
      adminUserId,
      status: "approved",
      rejectReason: null,
      reviewedAt: NOW,
    });
    const deletion = deleteAccount();
    await waitUntilBlocked(deletion);
    // Fails at once if the deletion has the player
    await transaction.execute("set local lock_timeout = '100ms'");
    assert.ok(await getPlayerVipForUpdate({ db: transaction, playerId: player.playerId }));

    // In an object, because awaiting the promise here would never end
    return { deletion };
  });

  assert.equal((await deletion).status, 204);
  assert.equal((await readClaim(claimId)).status, "approved");
});

test("a claim sent during the deletion of the account never keeps the Instagram account", async () => {
  const [creation, deletionAfterIt] = await sendBeforeCommit(
    () => sendClaim("craque"),
    () => deleteAccount()
  );
  assert.deepEqual([creation.status, deletionAfterIt.status], [201, 204]);
  await assertClosedByDeletion();

  const otherPlayer = await createTestPlayer();
  const [deletion, refusedCreation] = await sendBeforeCommit(
    () => deleteAccount(otherPlayer),
    () => sendClaim("craque", otherPlayer)
  );
  assert.equal(deletion.status, 204);
  assertRefusal(refusedCreation, 404, "player_not_found");
  assert.deepEqual(await readPlayerClaims(otherPlayer), []);
});

// Only an account deleted by a version from before the claims were closed has it
test("the pending claim of a deleted player is not approved, but can be rejected", async () => {
  const claimId = await createClaim();
  await db.update(players).set({ deletedAt: NOW }).where(eq(players.id, player.playerId));

  assertRefusal(await approve(claimId), 409, "share_claim_player_deleted");
  assert.equal((await readClaim(claimId)).status, "pending");
  await assertRewards(0);
  assert.equal((await listClaims()).claims[0].player.isDeleted, true);
  assert.equal((await reject(claimId)).status, 204);
});

test("the database refuses a second approved or pending claim of a player", async () => {
  for (const status of ["approved", "pending"] as const) {
    const { playerId } = await createTestPlayer();
    const insertClaim = (instagramHandle: string) =>
      db.insert(playerShareClaims).values({ playerId, instagramHandle, status });
    await insertClaim(`${status}_1`);

    await assert.rejects(insertClaim(`${status}_2`));
  }
});

test("the admin sees the pending claims first, in pages, with the player", async () => {
  const claimPlayers = [
    player,
    ...(await Promise.all(Array.from({ length: 3 }, createTestPlayer))),
  ];
  const claimIds: string[] = [];

  for (const [index, claimPlayer] of claimPlayers.entries()) {
    claimIds.push(await createClaim(`craque_${index}`, claimPlayer));
  }

  await reject(claimIds[0], "Perfil privado");
  mock.timers.tick(1000);
  await approve(claimIds[1]);

  const { claims, ...page } = await listClaims();
  assert.deepEqual(page, { page: 1, limit: 20, total: 4 });
  assert.deepEqual(
    claims.map(({ id }: { id: string }) => id),
    [claimIds[2], claimIds[3], claimIds[1], claimIds[0]]
  );
  const { name } = await readPlayer(player.playerId);
  assert.deepEqual(claims[3], {
    id: claimIds[0],
    network: "instagram",
    instagramHandle: "craque_0",
    status: "rejected",
    rejectReason: "Perfil privado",
    createdAt: claims[3].createdAt,
    reviewedAt: NOW.toISOString(),
    player: { id: player.playerId, name, isDeleted: false },
  });

  const pendingPage = await listClaims("?status=pending&page=2&limit=1");
  assert.deepEqual(
    [pendingPage.total, pendingPage.claims.map(({ id }: { id: string }) => id)],
    [2, [claimIds[3]]]
  );
  assert.equal((await listClaims("?status=approved")).total, 1);

  for (const query of ["?status=other", "?limit=101", "?page=0", "?search=a"]) {
    const { status } = await send("GET", `/admin/share-claims${query}`, adminCookie);
    assert.equal(status, 400, query);
  }
});
