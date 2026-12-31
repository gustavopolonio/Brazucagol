import { useIntegrationServices } from "@/integrationTests/services";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { after, before, beforeEach, mock, test } from "node:test";
import { setImmediate as waitForImmediate } from "node:timers/promises";
import { eq, sql } from "drizzle-orm";
import Fastify, { type FastifyInstance } from "fastify";
import { paymentOrderItems, paymentOrders, seasons } from "@/db/schema";
import {
  createClub,
  createLeague,
  createPlayer,
  createSeason,
  createSessionCookie,
  getTransferPassItemId,
  getVipItemId,
  giveClubItem,
  givePlayerItem,
  HOUR_IN_SECONDS,
  readClubItemQuantity,
  readNotifications,
  readPlayer,
  readPlayerItemQuantity,
} from "@/integrationTests/fixtures";
import { db, type Transaction } from "@/lib/drizzle";
import { redisClient } from "@/lib/redis";
import { errorHandler } from "@/plugins/errorHandler";
import { protectedRoutes } from "@/plugins/protectedRoutes";
import { upsertPlayerItemQuantityIncrease } from "@/repositories/playerItemsRepository";
import { processLeaguePrizes } from "@/services/clubPrizesService";
import { getClubDetails } from "@/services/clubDirectory";
import { processHourLeaderboardRewards } from "@/services/hourLeaderboardRewardsService";
import { confirmInfinitePayWebhookPayment } from "@/services/paymentWebhook";
import { createPaymentWebhookToken } from "@/services/paymentWebhookToken";
import { consumeVipItem } from "@/services/vip";

const NOW = new Date("2026-03-10T15:30:00.000Z");
const DAY_IN_SECONDS = 24 * HOUR_IN_SECONDS;
const NEXT_SEASON_ENDS_AT = daysFromNow(60);

let fastify: FastifyInstance;
let clubId: string;
let presidentCookie: string;
let playerId: string;
let playerCookie: string;
let dayVipItemId: string;
let seasonId: string;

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
  const president = await createPlayer({ clubId, role: "president" });
  const player = await createPlayer({ clubId });
  playerId = player.playerId;
  presidentCookie = await createSessionCookie(president.userId);
  playerCookie = await createSessionCookie(player.userId);
  dayVipItemId = await getVipItemId(DAY_IN_SECONDS);
  seasonId = await createSeason({ startsAt: daysFromNow(-30), endsAt: daysFromNow(10) });
});

function daysFromNow(days: number): Date {
  return new Date(NOW.getTime() + days * DAY_IN_SECONDS * 1000);
}

async function send(cookie: string, method: "GET" | "POST", url: string, payload?: object) {
  const response = await fastify.inject({ method, url, payload, headers: { cookie } });

  return { status: response.statusCode, body: response.json() };
}

function consume(payload: { quantity: number } | { useAll: true }) {
  return send(playerCookie, "POST", "/players/items/vip/consume", {
    itemId: dayVipItemId,
    ...payload,
  });
}

function giveToPlayer(quantity: number, itemId = dayVipItemId) {
  return send(presidentCookie, "POST", `/clubs/${clubId}/items/give`, {
    targetPlayerId: playerId,
    itemId,
    quantity,
    reason: "gift",
  });
}

// [quantity, expiresAt, expiryType] of the lots of the day VIP
async function readLots(owner: "player" | "club") {
  const { body } =
    owner === "player"
      ? await send(playerCookie, "GET", "/players/items")
      : await send(presidentCookie, "GET", `/clubs/${clubId}/items`);
  const toLots = (items: Array<{ id: string; lots: Array<Record<string, unknown>> }>) =>
    items
      .filter((item) => item.id === dayVipItemId)
      .flatMap((item) => item.lots.map((lot) => [lot.quantity, lot.expiresAt, lot.expiryType]));

  return { usable: toLots(body.items), expired: toLots(body.expiredItems) };
}

// The payment provider says that the order was paid
async function buyWithRealMoney(quantity: number): Promise<void> {
  const orderNsu = crypto.randomUUID();
  const amountCents = quantity * 499;
  const [{ paymentOrderId }] = await db
    .insert(paymentOrders)
    .values({ playerId, buyerEmail: "buyer@throwaway.test", amountCents, orderNsu })
    .returning({ paymentOrderId: paymentOrders.id });
  await db.insert(paymentOrderItems).values({
    paymentOrderId,
    storeItemId: dayVipItemId,
    quantity,
    unitPriceCents: 499,
    amountCents,
  });
  mock.method(globalThis, "fetch", async () =>
    Response.json({
      success: true,
      paid: true,
      amount: amountCents,
      paid_amount: amountCents,
      installments: 1,
      capture_method: "pix",
    })
  );

  await confirmInfinitePayWebhookPayment({
    token: createPaymentWebhookToken(orderNsu),
    payload: {
      amount: amountCents,
      order_nsu: orderNsu,
      invoice_slug: orderNsu,
      transaction_nsu: orderNsu,
    },
  });
}

async function readActiveVipDays(): Promise<number> {
  const { vipExpiresAt } = await readPlayer(playerId);
  return vipExpiresAt ? (vipExpiresAt.getTime() - Date.now()) / (DAY_IN_SECONDS * 1000) : 0;
}

test("a ranking VIP expires 30 days after it is received, and the notification says it", async () => {
  await redisClient.zadd("leaderboard:v1:hour:2026031011", 9, playerId);
  await processHourLeaderboardRewards("2026031011");

  const lot = { quantity: 1, expiresAt: daysFromNow(30).toISOString(), expiryType: "fixed_date" };
  const readInventory = async () => (await send(playerCookie, "GET", "/players/items")).body;
  const item = {
    id: await getVipItemId(HOUR_IN_SECONDS),
    name: "VIP 1h",
    type: "vip",
    durationSeconds: HOUR_IN_SECONDS,
    quantity: 1,
    lots: [lot],
  };
  assert.deepEqual(await readInventory(), { items: [item], expiredItems: [] });
  const notifications = await readNotifications(playerId);
  const vipNotification = notifications.find(({ type }) => type === "vip_received");
  assert.deepEqual((vipNotification.payload as { lots: unknown }).lots, [lot]);

  mock.timers.setTime(daysFromNow(30).getTime() - 1);
  playerCookie = await createSessionCookie((await readPlayer(playerId)).userId);
  assert.equal((await readInventory()).items.length, 1);
  mock.timers.setTime(daysFromNow(30).getTime());
  assert.deepEqual(await readInventory(), { items: [], expiredItems: [item] });
});

test("a purchased VIP never expires and does not join the lots of the prizes", async () => {
  await givePlayerItem({ playerId, itemId: dayVipItemId, quantity: 1, expiresAt: daysFromNow(3) });
  await buyWithRealMoney(1);
  await buyWithRealMoney(3);

  assert.deepEqual((await readLots("player")).usable, [
    [1, daysFromNow(3).toISOString(), "fixed_date"],
    [4, null, "never"],
  ]);
});

test("a club prize expires at the end of the season after the one won, also after given to a player", async () => {
  await createLeague({ seasonId, clubIds: [clubId] });
  await processLeaguePrizes(seasonId); // 35 VIPs of one day

  // The next season is not scheduled yet, so there is no date
  assert.deepEqual((await readLots("club")).usable, [[35, null, "end_of_next_season"]]);
  assert.equal((await giveToPlayer(2)).status, 200);
  assert.deepEqual((await readLots("player")).usable, [[2, null, "end_of_next_season"]]);

  const nextSeasonId = await createSeason({
    startsAt: daysFromNow(12),
    endsAt: NEXT_SEASON_ENDS_AT,
  });
  await createSeason({ startsAt: daysFromNow(61), endsAt: daysFromNow(100) });
  const nextSeasonLot = (quantity: number, endsAt: Date) => [
    quantity,
    endsAt.toISOString(),
    "end_of_next_season",
  ];
  assert.equal((await giveToPlayer(1)).status, 200);
  assert.deepEqual((await readLots("player")).usable, [nextSeasonLot(3, NEXT_SEASON_ENDS_AT)]);
  assert.deepEqual((await readLots("club")).usable, [nextSeasonLot(32, NEXT_SEASON_ENDS_AT)]);

  // A pause moves the end of the season, and the lots follow it
  await db
    .update(seasons)
    .set({ endsAt: daysFromNow(1) })
    .where(eq(seasons.id, nextSeasonId));
  assert.deepEqual((await readLots("player")).usable, [nextSeasonLot(3, daysFromNow(1))]);
  await db.update(seasons).set({ endsAt: NOW }).where(eq(seasons.id, nextSeasonId));

  assert.deepEqual(await readLots("club"), { usable: [], expired: [nextSeasonLot(32, NOW)] });
  assert.deepEqual(await readLots("player"), { usable: [], expired: [nextSeasonLot(3, NOW)] });
  assert.equal((await giveToPlayer(1)).status, 400);
  assert.equal((await consume({ quantity: 1 })).status, 400);
  const { userId } = await readPlayer(playerId);
  assert.equal((await getClubDetails({ clubId, userId })).resources.vipsCount, 0);
});

test("the club gives first the lots that expire first, each with its expiry, and never the expired ones", async () => {
  const lot = { clubId, itemId: dayVipItemId };
  await giveClubItem({ ...lot, quantity: 1 });
  await giveClubItem({ ...lot, quantity: 1, expiresAfterSeasonId: seasonId });
  await giveClubItem({ ...lot, quantity: 2, expiresAt: daysFromNow(5) });
  await giveClubItem({ ...lot, quantity: 9, expiresAt: NOW });

  const refused = await giveToPlayer(5);
  assert.deepEqual(refused, {
    status: 400,
    body: { error: "Club does not have enough item quantity." },
  });
  assert.deepEqual(await giveToPlayer(3), { status: 200, body: { clubId } });

  const givenLots = [
    [2, daysFromNow(5).toISOString(), "fixed_date"],
    [1, null, "end_of_next_season"],
  ];
  assert.deepEqual(await readLots("player"), { usable: givenLots, expired: [] });
  assert.deepEqual(await readLots("club"), {
    usable: [[1, null, "never"]],
    expired: [[9, NOW.toISOString(), "fixed_date"]],
  });
  const [notification] = await readNotifications(playerId);
  assert.deepEqual(
    (notification.payload as { lots: Array<Record<string, unknown>> }).lots.map((givenLot) => [
      givenLot.quantity,
      givenLot.expiresAt,
      givenLot.expiryType,
    ]),
    givenLots
  );
});

test("gifts at the same time never give more than the club has", async () => {
  await giveClubItem({ clubId, itemId: dayVipItemId, quantity: 2, expiresAt: daysFromNow(5) });
  await giveClubItem({ clubId, itemId: dayVipItemId, quantity: 2 });

  const gifts = await Promise.all(Array.from({ length: 6 }, () => giveToPlayer(1)));

  assert.equal(gifts.filter((gift) => gift.status === 200).length, 4);
  assert.equal(await readClubItemQuantity(clubId, dayVipItemId), 0);
  assert.equal(await readPlayerItemQuantity(playerId, dayVipItemId), 4);
});

test("the transfer pass keeps being given and never expires", async () => {
  const transferPassItemId = await getTransferPassItemId();
  await giveClubItem({ clubId, itemId: transferPassItemId, quantity: 1 });

  assert.equal((await giveToPlayer(1, transferPassItemId)).status, 200);

  const { body } = await send(playerCookie, "GET", "/players/items");
  assert.deepEqual(body.items[0].lots, [{ quantity: 1, expiresAt: null, expiryType: "never" }]);
});

test("the activation uses first the lots that expire first and never the expired ones", async () => {
  const lot = { playerId, itemId: dayVipItemId };
  await givePlayerItem({ ...lot, quantity: 1 });
  await givePlayerItem({ ...lot, quantity: 2, expiresAt: daysFromNow(20) });
  await givePlayerItem({ ...lot, quantity: 1, expiresAfterSeasonId: seasonId });
  await givePlayerItem({ ...lot, quantity: 1, expiresAt: daysFromNow(2) });
  await givePlayerItem({ ...lot, quantity: 9, expiresAt: NOW });

  assert.equal((await consume({ quantity: 6 })).status, 400);
  const { status, body } = await consume({ quantity: 2 });

  assert.equal(status, 200);
  assert.deepEqual([body.quantityConsumed, body.remainingQuantity], [2, 3]);
  assert.deepEqual((await readLots("player")).usable, [
    [1, daysFromNow(20).toISOString(), "fixed_date"],
    [1, null, "end_of_next_season"],
    [1, null, "never"],
  ]);

  assert.equal((await consume({ useAll: true })).body.quantityConsumed, 3);
  assert.equal(await readActiveVipDays(), 5);
  assert.equal(await readPlayerItemQuantity(playerId, dayVipItemId), 9);
  assert.equal((await consume({ useAll: true })).status, 400);
});

test("an activation above 21 active days is refused whole and says how much still fits", async () => {
  await givePlayerItem({ playerId, itemId: dayVipItemId, quantity: 24 });
  const refusedWith = (availableDays: number) => ({
    status: 409,
    body: {
      error: "active_vip_limit_exceeded",
      message: "The activation would exceed the limit of active VIP time.",
      maxActiveVipSeconds: 21 * DAY_IN_SECONDS,
      availableSeconds: availableDays * DAY_IN_SECONDS,
    },
  });

  assert.deepEqual(await consume({ useAll: true }), refusedWith(21));
  assert.equal((await consume({ quantity: 20 })).status, 200);
  assert.deepEqual(await consume({ quantity: 2 }), refusedWith(1));
  assert.equal(await readActiveVipDays(), 20);
  assert.equal(await readPlayerItemQuantity(playerId, dayVipItemId), 4);

  assert.equal((await consume({ quantity: 1 })).status, 200);
  assert.deepEqual(await consume({ quantity: 1 }), refusedWith(0));
  assert.equal(await readActiveVipDays(), 21);
});

test("activations at the same time never go above 21 active days, also with different VIPs", async () => {
  const halfDayVipItemId = await getVipItemId(12 * HOUR_IN_SECONDS);
  await givePlayerItem({ playerId, itemId: dayVipItemId, quantity: 26 });
  await givePlayerItem({ playerId, itemId: halfDayVipItemId, quantity: 4 });
  await consume({ quantity: 18 });

  const results = await Promise.allSettled(
    Array.from({ length: 12 }, (_, index) =>
      consumeVipItem({ playerId, itemId: index % 3 === 0 ? halfDayVipItemId : dayVipItemId })
    )
  );

  const usedDays =
    18 +
    (8 - (await readPlayerItemQuantity(playerId, dayVipItemId))) +
    (4 - (await readPlayerItemQuantity(playerId, halfDayVipItemId))) / 2;
  assert.equal(await readActiveVipDays(), usedDays);
  assert.ok(usedDays > 20 && usedDays <= 21);
  for (const result of results) {
    if (result.status === "rejected") {
      assert.equal(result.reason.name, "ActiveVipLimitError");
    }
  }
});

test("an activation and a gift of several lots at the same time do not block each other", async () => {
  await givePlayerItem({ playerId, itemId: dayVipItemId, quantity: 1, expiresAt: daysFromNow(5) });
  const countWaitingLocks = async () => {
    const { rows } = await db.execute<{ count: number }>(
      sql`select count(*)::int as "count" from pg_locks where not granted`
    );
    return rows[0].count;
  };
  const receiveLot = (transaction: Transaction, expiresAt: Date) =>
    upsertPlayerItemQuantityIncrease({
      db: transaction,
      playerId,
      itemId: dayVipItemId,
      quantityToIncrease: 1,
      expiry: { expiresAt, expiresAfterSeasonId: null },
    });
  let activation: ReturnType<typeof consumeVipItem>;

  await db.transaction(async (transaction) => {
    await receiveLot(transaction, daysFromNow(5)); // The lot that the player already has
    activation = consumeVipItem({ playerId, itemId: dayVipItemId });
    while ((await countWaitingLocks()) === 0) {
      await waitForImmediate();
    }
    await receiveLot(transaction, daysFromNow(6)); // A new lot
  });
  await activation;

  assert.equal(await readActiveVipDays(), 1);
  assert.equal(await readPlayerItemQuantity(playerId, dayVipItemId), 2);
});
