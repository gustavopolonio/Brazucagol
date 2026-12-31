import { useIntegrationServices } from "@/integrationTests/services";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { after, before, test } from "node:test";
import { eq, isNull, sql } from "drizzle-orm";
import Fastify, { type FastifyInstance } from "fastify";
import { clubs } from "@/db/schema";
import { createClub, createPlayer, createSessionCookie } from "@/integrationTests/fixtures";
import { db } from "@/lib/drizzle";
import { errorHandler } from "@/plugins/errorHandler";
import { protectedRoutes } from "@/plugins/protectedRoutes";
import { publicClubsRoutes } from "@/routes/clubs";
import { publicPlayersRoutes } from "@/routes/players";
import { brazilianClubs } from "@/scripts/data/brazilianClubs";
import { clubKits } from "@/scripts/data/clubKits";
import { type ClubKit } from "@/utils/clubKit";

const KIT = clubKits["São Paulo"]!.kit;

let fastify: FastifyInstance;

useIntegrationServices({ now: new Date("2026-03-10T15:30:00.000Z") });

before(async () => {
  fastify = Fastify();
  fastify.setErrorHandler(errorHandler);
  fastify.register(publicClubsRoutes);
  fastify.register(publicPlayersRoutes);
  fastify.register(protectedRoutes);
  await fastify.ready();
});

after(() => fastify.close());

async function get(url: string, cookie?: string) {
  const response = await fastify.inject({ method: "GET", url, headers: cookie ? { cookie } : {} });
  assert.equal(response.statusCode, 200, response.body);
  return response.json();
}

function setKit(clubId: string, kit: unknown) {
  return db
    .update(clubs)
    .set({ kit: kit as ClubKit })
    .where(eq(clubs.id, clubId));
}

/** The kit of the club in every answer that has it. */
async function getKits(clubId: string) {
  const { playerId, userId } = await createPlayer({ clubId });
  const [clubList, club, ownProfile, publicProfile] = await Promise.all([
    get("/clubs"),
    get(`/clubs/${clubId}`),
    get("/players/me", await createSessionCookie(userId)),
    get(`/players/${playerId}/profile`),
  ]);

  return [
    clubList.clubs.find(({ id }: { id: string }) => id === clubId).kit,
    club.kit,
    ownProfile.club.kit,
    publicProfile.club.kit,
  ];
}

// The real command, with the environment of these tests: the throwaway database.
function runSeed(): string {
  const { status, stdout, stderr } = spawnSync(
    process.execPath,
    ["--import", "tsx", "src/scripts/seed-clubs.ts"],
    { encoding: "utf8" }
  );
  assert.equal(status, 0, stderr);
  return stdout;
}

function listSeededClubs() {
  return db
    .select({ id: clubs.id, name: clubs.name, kit: clubs.kit })
    .from(clubs)
    .orderBy(clubs.name);
}

test("the clubs and the profiles of the players have the kit of the club", async () => {
  const clubId = await createClub("Aurora");
  await setKit(clubId, KIT);

  assert.deepEqual(await getKits(clubId), [KIT, KIT, KIT, KIT]);
});

test("a club without a kit, or with one that cannot be read, has null", async () => {
  const clubId = await createClub("Aurora");
  assert.deepEqual(await getKits(clubId), [null, null, null, null]);

  await setKit(clubId, { shirt: "blue" });
  assert.deepEqual(await getKits(clubId), [null, null, null, null]);
});

test("the seed fills the kits, changes only what is different and keeps the clubs", async () => {
  assert.match(runSeed(), /80 clubs: 80 inserted, 0 updated, 0 unchanged/);

  const seededClubs = await listSeededClubs();
  for (const { name, kit } of seededClubs) {
    assert.deepEqual(kit, clubKits[name]?.kit ?? null, name);
  }

  const kitsCount = Object.keys(clubKits).length;
  const clubsWithoutKit = await db.select({ id: clubs.id }).from(clubs).where(isNull(clubs.kit));
  assert.equal(clubsWithoutKit.length, brazilianClubs.length - kitsCount);

  assert.match(runSeed(), /80 clubs: 0 inserted, 0 updated, 80 unchanged/);

  // As in a database from before the kits
  await db.update(clubs).set({ kit: sql`null` });
  assert.match(
    runSeed(),
    new RegExp(`0 inserted, ${kitsCount} updated, ${brazilianClubs.length - kitsCount} unchanged`)
  );
  assert.deepEqual(await listSeededClubs(), seededClubs);
});
