import { useIntegrationServices } from "@/integrationTests/services";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { after, before, beforeEach, test } from "node:test";
import { eq } from "drizzle-orm";
import Fastify, { type FastifyInstance, type InjectOptions } from "fastify";
import { clubMembers, players, users } from "@/db/schema";
import {
  createClub,
  createPlayer,
  createSessionCookie,
  readActiveMemberships,
  readPlayer,
} from "@/integrationTests/fixtures";
import { db } from "@/lib/drizzle";
import { errorHandler } from "@/plugins/errorHandler";
import { protectedRoutes } from "@/plugins/protectedRoutes";

const REFUSED = {
  status: 403,
  body: { error: "Admin accounts cannot create a player or play." },
};

let fastify: FastifyInstance;
let clubId: string;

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
});

async function createAccount(role: "admin" | "user") {
  const [{ userId }] = await db
    .insert(users)
    .values({ name: role, email: `${role}@throwaway.test`, role })
    .returning({ userId: users.id });

  return { userId, cookie: await createSessionCookie(userId) };
}

async function send(
  cookie: string,
  method: "PATCH" | "POST",
  url: string,
  payload?: InjectOptions["payload"]
) {
  const response = await fastify.inject({ method, url, payload, headers: { cookie } });

  return { status: response.statusCode, body: response.json() };
}

test("an admin does not get a player nor a club, and the name stays free", async () => {
  const admin = await createAccount("admin");
  const newPlayer = { playerName: "Zico", clubId };

  assert.deepEqual(await send(admin.cookie, "POST", "/players", newPlayer), REFUSED);

  assert.deepEqual(await db.select().from(players), []);
  assert.deepEqual(await db.select().from(clubMembers), []);
  const [{ hasPlayer }] = await db.select().from(users).where(eq(users.id, admin.userId));
  assert.equal(hasPlayer, false);

  const user = await createAccount("user");
  assert.equal((await send(user.cookie, "POST", "/players", newPlayer)).status, 201);
});

test("the session of a user that becomes an admin stops creating players at once", async () => {
  const { cookie, userId } = await createAccount("user");
  await db.update(users).set({ role: "admin" }).where(eq(users.id, userId));

  assert.deepEqual(await send(cookie, "POST", "/players", { playerName: "Zico", clubId }), REFUSED);
  assert.deepEqual(await db.select().from(players), []);
});

test("an admin that already had a player keeps it as it was, but does nothing with it", async () => {
  const otherClubId = await createClub("Other club");
  const { playerId, userId } = await createPlayer({ clubId, role: "president" });
  const { playerId: teammateId } = await createPlayer({ clubId, role: "captain" });
  await db.update(users).set({ role: "admin" }).where(eq(users.id, userId));
  const playerBefore = await readPlayer(playerId);
  const cookie = await createSessionCookie(userId);
  const requests = [
    ["POST", "/players", { playerName: "Zico", clubId }],
    ["PATCH", `/players/${playerId}`, { playerName: "Zico" }],
    ["POST", "/players/items/transfer-pass/use", { targetClubId: otherClubId }],
    ["POST", "/transfer-proposals", { targetPlayerId: teammateId }],
    ["POST", `/transfer-proposals/${crypto.randomUUID()}/accept`],
    ["POST", `/clubs/${clubId}/roles/assign`, { targetPlayerId: teammateId, role: "director" }],
    ["POST", `/clubs/${clubId}/roles/remove`, { targetPlayerId: teammateId }],
    ["POST", `/clubs/${clubId}/presidency/claim`],
    ["POST", `/clubs/${clubId}/presidency/resign`],
  ] as const;

  for (const [method, url, payload] of requests) {
    assert.deepEqual(await send(cookie, method, url, payload), REFUSED, url);
  }

  assert.deepEqual(await readPlayer(playerId), playerBefore);
  const memberships = [
    ...(await readActiveMemberships(playerId)),
    ...(await readActiveMemberships(teammateId)),
  ];
  assert.deepEqual(
    memberships.map((membership) => [membership.playerId, membership.clubId, membership.role]),
    [
      [playerId, clubId, "president"],
      [teammateId, clubId, "captain"],
    ]
  );
});
