import { useIntegrationServices } from "@/integrationTests/services";
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { eq } from "drizzle-orm";
import Fastify, { type FastifyInstance } from "fastify";
import { playerItems, storeItems, users } from "@/db/schema";
import {
  createClub,
  createSessionCookie,
  getTransferPassItemId,
  readActiveMemberships,
  readPlayer,
} from "@/integrationTests/fixtures";
import { db } from "@/lib/drizzle";
import { errorHandler } from "@/plugins/errorHandler";
import { protectedRoutes } from "@/plugins/protectedRoutes";

const PLAYER_NAME = "Craque";

let fastify: FastifyInstance;
let clubId: string;
let userId: string;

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
  [{ userId }] = await db
    .insert(users)
    .values({ name: "User", email: "user@throwaway.test" })
    .returning({ userId: users.id });
});

async function createPlayerByRequest() {
  const response = await fastify.inject({
    method: "POST",
    url: "/players",
    payload: { playerName: PLAYER_NAME, clubId },
    headers: { cookie: await createSessionCookie(userId) },
  });
  assert.equal(response.statusCode, 201, response.body);
  const body = response.json();

  // The player is complete with or without the free pass
  const player = await readPlayer(body.player.id);
  assert.equal(player.userId, userId);
  assert.equal(player.name, PLAYER_NAME);
  assert.equal(body.club.id, clubId);
  assert.deepEqual(
    (await readActiveMemberships(player.id)).map((membership) => membership.clubId),
    [clubId]
  );

  return body;
}

async function readPlayerItems(playerId: string) {
  return db
    .select({ itemId: playerItems.itemId, quantity: playerItems.quantity })
    .from(playerItems)
    .where(eq(playerItems.playerId, playerId));
}

test("the answer has the item id of the free transfer pass, which is in the inventory", async () => {
  const transferPassItemId = await getTransferPassItemId();

  const { player, freeTransferPass } = await createPlayerByRequest();

  assert.deepEqual(freeTransferPass, { isGranted: true, itemId: transferPassItemId });
  assert.deepEqual(await readPlayerItems(player.id), [{ itemId: transferPassItemId, quantity: 1 }]);
});

test("without the item in the store the player is created and the answer says there is no pass", async () => {
  await db.delete(storeItems).where(eq(storeItems.type, "transfer_pass"));

  const { player, freeTransferPass } = await createPlayerByRequest();

  assert.deepEqual(freeTransferPass, { isGranted: false, itemId: null });
  assert.deepEqual(await readPlayerItems(player.id), []);
});
