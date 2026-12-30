import { useIntegrationServices } from "@/integrationTests/services";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { after, before, beforeEach, mock, test } from "node:test";
import { eq } from "drizzle-orm";
import Fastify, { type FastifyInstance } from "fastify";
import { clubMembers, players, playerTotalStats, users } from "@/db/schema";
import { createClub, createSessionCookie } from "@/integrationTests/fixtures";
import { db } from "@/lib/drizzle";
import { errorHandler } from "@/plugins/errorHandler";
import { protectedRoutes } from "@/plugins/protectedRoutes";

const NAME_TAKEN = { status: 409, body: { error: "Player name already taken." } };
const ALREADY_CREATED = {
  status: 409,
  body: { error: "Player already created for this account." },
};

interface TestAccount {
  userId: string;
  cookie: string;
}

let fastify: FastifyInstance;
let clubId: string;
let account: TestAccount;
let otherAccount: TestAccount;

useIntegrationServices({ now: new Date("2026-03-10T15:30:00.000Z") });

before(async () => {
  fastify = Fastify();
  fastify.setErrorHandler(errorHandler);
  fastify.register(protectedRoutes);
  await fastify.ready();
});

after(() => fastify.close());

beforeEach(async () => {
  clubId = await createClub("Club");
  account = await createAccountWithoutPlayer();
  otherAccount = await createAccountWithoutPlayer();
});

async function createAccountWithoutPlayer(): Promise<TestAccount> {
  const name = `account-${crypto.randomUUID()}`;
  const [{ userId }] = await db
    .insert(users)
    .values({ name, email: `${name}@throwaway.test` })
    .returning({ userId: users.id });

  return { userId, cookie: await createSessionCookie(userId) };
}

async function postPlayer({ cookie }: TestAccount, playerName: string) {
  const response = await fastify.inject({
    method: "POST",
    url: "/players",
    payload: { playerName, clubId },
    headers: { cookie },
  });

  return { status: response.statusCode, body: response.json() };
}

/**
 * Sends the two requests and only lets them write after both passed the checks of the route, so it is
 * always the database that refuses one of them.
 */
async function postAtTheSameTime(
  firstRequest: [TestAccount, string],
  secondRequest: [TestAccount, string]
) {
  let startWriting = () => {};
  const bothPassedTheChecks = new Promise<void>((resolve) => {
    startWriting = resolve;
  });
  const runTransaction = db.transaction.bind(db);
  let waitingRequestsCount = 0;
  const transactionMock = mock.method(db, "transaction", (async (...transactionArguments) => {
    waitingRequestsCount += 1;

    if (waitingRequestsCount === 2) {
      startWriting();
    }

    await bothPassedTheChecks;
    return runTransaction(...transactionArguments);
  }) as typeof db.transaction);

  const answers = await Promise.all([postPlayer(...firstRequest), postPlayer(...secondRequest)]);
  transactionMock.mock.restore();

  return {
    created: answers.filter(({ status }) => status === 201),
    refused: answers.filter(({ status }) => status !== 201),
  };
}

// The refused request leaves nothing behind
async function assertOnlyPlayer({ id, userId }: { id: string; userId: string }) {
  const [storedPlayers, memberships, totalStats, storedUsers] = await Promise.all([
    db.select({ id: players.id, userId: players.userId }).from(players),
    db.select({ playerId: clubMembers.playerId }).from(clubMembers),
    db.select({ playerId: playerTotalStats.playerId }).from(playerTotalStats),
    db.select({ id: users.id, hasPlayer: users.hasPlayer }).from(users),
  ]);

  assert.deepEqual(storedPlayers, [{ id, userId }]);
  assert.deepEqual(memberships, [{ playerId: id }]);
  assert.deepEqual(totalStats, [{ playerId: id }]);
  assert.deepEqual(
    storedUsers.filter(({ hasPlayer }) => hasPlayer).map((user) => user.id),
    [userId]
  );
}

test("two accounts that ask for the same name at the same time: one gets it, the other a 409", async () => {
  const { created, refused } = await postAtTheSameTime([account, "Zico"], [otherAccount, "Zico"]);

  assert.equal(created.length, 1);
  assert.deepEqual(refused, [NAME_TAKEN]);
  await assertOnlyPlayer(created[0].body.player);

  // The account that was refused can still choose another name
  const refusedAccount = created[0].body.player.userId === account.userId ? otherAccount : account;
  assert.equal((await postPlayer(refusedAccount, "Zico 2")).status, 201);
});

test("names that only differ in uppercase letters are the same name, also at the same time", async () => {
  const { created, refused } = await postAtTheSameTime([account, "Édson"], [otherAccount, "ÉDSON"]);

  assert.equal(created.length, 1);
  assert.deepEqual(refused, [NAME_TAKEN]);
  await assertOnlyPlayer(created[0].body.player);

  const refusedAccount = created[0].body.player.userId === account.userId ? otherAccount : account;
  assert.deepEqual(await postPlayer(refusedAccount, "édson"), NAME_TAKEN);
  assert.equal((await postPlayer(refusedAccount, "Edson")).status, 201);
});

test("the name of a deleted player is free, in any case", async () => {
  const { body } = await postPlayer(account, "Gol");
  assert.deepEqual(await postPlayer(otherAccount, "gol"), NAME_TAKEN);
  await db.update(players).set({ deletedAt: new Date() }).where(eq(players.id, body.player.id));

  const { status, body: otherBody } = await postPlayer(otherAccount, "gol");

  assert.equal(status, 201);
  assert.equal(otherBody.player.name, "gol");
});

test("one account that asks for two names at the same time gets one player and a 409", async () => {
  const { created, refused } = await postAtTheSameTime([account, "Zico"], [account, "Socrates"]);

  assert.equal(created.length, 1);
  assert.deepEqual(refused, [ALREADY_CREATED]);
  await assertOnlyPlayer(created[0].body.player);
});

test("the same request sent twice at the same time is a player already created", async () => {
  const { created, refused } = await postAtTheSameTime([account, "Zico"], [account, "Zico"]);

  assert.equal(created.length, 1);
  assert.deepEqual(refused, [ALREADY_CREATED]);
  await assertOnlyPlayer(created[0].body.player);
});

test("one request after the other gets the same answers", async () => {
  const { status, body } = await postPlayer(account, "Zico");
  assert.equal(status, 201);

  assert.deepEqual(await postPlayer(otherAccount, "Zico"), NAME_TAKEN);
  assert.deepEqual(await postPlayer(account, "Socrates"), ALREADY_CREATED);
  await assertOnlyPlayer(body.player);
});
