/**
 * Runs GET /transfer-market/movements and the real transfer services against a real Postgres. It is skipped
 * without THROWAWAY_TEST_DATABASE_URL, never reads `.env` and refuses a database that is not local or whose
 * name does not start with `throwaway_`. Redis is not needed. From `backend/`, with an empty database:
 *
 *   export THROWAWAY_TEST_DATABASE_URL=postgresql://postgres@127.0.0.1:5650/throwaway_transfer_movements
 *   DOTENV_CONFIG_PATH=/dev/null npx drizzle-kit push --dialect postgresql --schema ./src/db/schema.ts --url "$THROWAWAY_TEST_DATABASE_URL"
 *   npx tsx --experimental-test-module-mocks --test src/routes/transferMovements.integration.test.ts
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, mock, test } from "node:test";
import { eq, inArray, sql } from "drizzle-orm";
import Fastify, { type FastifyInstance } from "fastify";
import { DELETED_PLAYER_NAME } from "@/config/deletedPlayer";
import {
  clubItems,
  clubMembers,
  clubs,
  matches,
  playerItems,
  players,
  storeItems,
  users,
  type ClubMember,
} from "@/db/schema";

const THROWAWAY_DATABASE_PREFIX = "throwaway_";
const MOVEMENTS_URL = "/transfer-market/movements";
const databaseUrl = process.env.THROWAWAY_TEST_DATABASE_URL;

interface TestPlayer {
  id: string;
  name: string;
  userId: string;
  email: string;
}

let session: { user: { id: string; role: string; email: string; hasPlayer: boolean } } | null =
  null;
let fastify: FastifyInstance;
let db: (typeof import("@/lib/drizzle"))["db"];
let clubTransfer: typeof import("@/services/clubTransfer");
let playerTransfer: typeof import("@/services/playerTransfer");
let clubMembershipTransfer: typeof import("@/services/clubMembershipTransfer");
let transferMovementsSchema: (typeof import("@/services/transferMovements"))["transferMovementsSchema"];

// The names are unique, so the test can run again on the same database
const runId = randomUUID().slice(0, 8);
const userIds: string[] = [];
const clubIdByName: Record<string, string> = {};
let transferPassItemId: string;

function assertThrowawayDatabaseUrl(url: string): void {
  const { hash, hostname, pathname, protocol, search } = new URL(url);

  // The parameters of the URL can replace its host, so none is accepted.
  if (
    !["postgres:", "postgresql:"].includes(protocol) ||
    !["127.0.0.1", "localhost"].includes(hostname) ||
    !pathname.startsWith(`/${THROWAWAY_DATABASE_PREFIX}`) ||
    search ||
    hash
  ) {
    throw new Error(
      `Refused: THROWAWAY_TEST_DATABASE_URL must be a local database named ${THROWAWAY_DATABASE_PREFIX}*, without parameters.`
    );
  }
}

function mockModule(relativePath: string, namedExports: Record<string, unknown>) {
  mock.module(new URL(relativePath, import.meta.url).href, { namedExports });
}

async function replaceExports(relativePath: string, replacedExports: Record<string, unknown>) {
  const originalExports = await import(new URL(relativePath, import.meta.url).href);
  mockModule(relativePath, { ...originalExports, ...replacedExports });
}

async function createClub(name: string): Promise<void> {
  const [club] = await db
    .insert(clubs)
    .values({ name: `${name} ${runId}`, primaryColor: "#000000", secondaryColor: "#ffffff" })
    .returning();
  clubIdByName[name] = club.id;
}

async function createPlayer(
  name: string,
  clubName: string,
  role: ClubMember["role"] = "player"
): Promise<TestPlayer> {
  const uniqueName = `${name} ${runId}`;
  const email = `${randomUUID()}@throwaway.test`;
  const [user] = await db
    .insert(users)
    .values({ name: uniqueName, email, hasPlayer: true })
    .returning();
  userIds.push(user.id);
  const [player] = await db
    .insert(players)
    .values({ name: uniqueName, userId: user.id })
    .returning();
  await db
    .insert(clubMembers)
    .values({ playerId: player.id, clubId: clubIdByName[clubName], role });
  await db
    .insert(playerItems)
    .values({ playerId: player.id, itemId: transferPassItemId, quantity: 5 });

  return { id: player.id, name: uniqueName, userId: user.id, email };
}

function movePlayerWithPass(player: TestPlayer, destinationClubName: string) {
  return playerTransfer.useTransferPassToJoinClub({
    userId: player.userId,
    destinationClubId: clubIdByName[destinationClubName],
  });
}

// Runs the callback while the club plays, then finishes its match
async function duringMatch(clubName: string, callback: () => Promise<void>): Promise<void> {
  const [match] = await db
    .insert(matches)
    .values({
      type: "friendly",
      status: "in_progress",
      clubHomeId: clubIdByName[clubName],
      clubAwayId: clubIdByName.Rival,
      date: new Date(),
    })
    .returning();

  try {
    await callback();
  } finally {
    await db.update(matches).set({ status: "finished" }).where(eq(matches.id, match.id));
  }
}

async function getMovements(query = "?limit=100") {
  const response = await fastify.inject({ method: "GET", url: `${MOVEMENTS_URL}${query}` });
  assert.equal(response.statusCode, 200, response.body);
  return transferMovementsSchema.parse(response.json()).movements;
}

async function getPlayerMovements(player: TestPlayer) {
  const movements = await getMovements();
  return movements.filter((movement) => movement.player.id === player.id);
}

// "from > to", without the suffix of this run
async function getPlayerMoves(player: TestPlayer): Promise<string[]> {
  const movements = await getPlayerMovements(player);
  return movements.map((movement) =>
    `${movement.fromClub.name} > ${movement.toClub.name}`.replaceAll(` ${runId}`, "")
  );
}

describe(
  "transfer movements on a real Postgres",
  { skip: databaseUrl ? false : "THROWAWAY_TEST_DATABASE_URL is not set" },
  () => {
    let viewer: TestPlayer;
    let president: TestPlayer;

    before(async () => {
      assertThrowawayDatabaseUrl(databaseUrl!);

      // Mocking env also keeps the .env file from being loaded
      mockModule("../env/index.ts", { env: { DATABASE_URL: databaseUrl } });
      mockModule("../lib/redis.ts", {
        redisClient: { publish: async () => 0, scan: async () => ["0", []] },
      });
      mockModule("../lib/auth.ts", { auth: { api: { getSession: async () => session } } });
      // Side effects outside of this test: achievements, presence in Redis and sockets
      await replaceExports("../services/achievements.ts", { unlockAchievement: async () => {} });
      await replaceExports("../services/gameplayPresenceStore.ts", {
        clearGameplayPresence: async () => {},
      });
      await replaceExports("../sockets/chatRooms.ts", { syncPlayerClubChatRoom: async () => {} });
      await replaceExports("../sockets/clubRooms.ts", { syncPlayerClubRoom: async () => {} });

      ({ db } = await import("@/lib/drizzle"));
      const { rows } = await db.execute<{ name: string }>(sql`select current_database() as name`);
      assert.ok(rows[0].name.startsWith(THROWAWAY_DATABASE_PREFIX), "Refused: not a throwaway one");

      clubTransfer = await import("@/services/clubTransfer");
      playerTransfer = await import("@/services/playerTransfer");
      clubMembershipTransfer = await import("@/services/clubMembershipTransfer");
      ({ transferMovementsSchema } = await import("@/services/transferMovements"));
      const { protectedRoutes } = await import("@/plugins/protectedRoutes");

      fastify = Fastify();
      fastify.register(protectedRoutes);
      await fastify.ready();

      for (const clubName of ["Home", "Away", "Third", "Rival"]) {
        await createClub(clubName);
      }

      const [transferPassItem] = await db
        .insert(storeItems)
        .values({
          name: `Transfer pass ${runId}`,
          type: "transfer_pass",
          pricingType: "coins_only",
          coinPriceCents: 1,
        })
        .returning();
      transferPassItemId = transferPassItem.id;
      await db
        .insert(clubItems)
        .values({ clubId: clubIdByName.Away, itemId: transferPassItemId, quantity: 5 });

      viewer = await createPlayer("Viewer", "Rival");
      president = await createPlayer("President", "Away", "president");
      session = {
        user: { id: viewer.userId, role: "user", email: viewer.email, hasPlayer: true },
      };
    });

    after(async () => {
      if (!db) {
        return;
      }

      // The players, memberships, matches and items of the run are deleted in cascade
      if (userIds.length > 0) {
        await db.delete(users).where(inArray(users.id, userIds));
      }
      const clubIds = Object.values(clubIdByName);
      if (clubIds.length > 0) {
        await db.delete(clubs).where(inArray(clubs.id, clubIds));
      }
      if (transferPassItemId) {
        await db.delete(storeItems).where(eq(storeItems.id, transferPassItemId));
      }

      await fastify?.close();
      await db.$client.end();
    });

    test("a first club is not a transfer, a used pass is", async () => {
      const player = await createPlayer("Pass", "Home");
      assert.deepEqual(await getPlayerMovements(player), []);

      const startedAt = Date.now();
      await movePlayerWithPass(player, "Away");

      const [movement, ...otherMovements] = await getPlayerMovements(player);
      assert.deepEqual(otherMovements, []);
      assert.ok(Date.parse(movement.transferredAt) >= startedAt);
      assert.deepEqual(movement, {
        player: { id: player.id, name: player.name, isDeleted: false },
        fromClub: { id: clubIdByName.Home, name: `Home ${runId}`, logoUrl: null },
        toClub: { id: clubIdByName.Away, name: `Away ${runId}`, logoUrl: null },
        transferredAt: movement.transferredAt,
        tookEffectNextRound: false,
      });
    });

    test("a proposal is listed only after it is accepted", async () => {
      const player = await createPlayer("Proposal", "Home");
      const { proposalId } = await clubTransfer.createTransferProposal({
        actorPlayerId: president.id,
        targetPlayerId: player.id,
        transferPassItemId,
      });
      assert.deepEqual(await getPlayerMoves(player), []);

      await clubTransfer.acceptTransferProposal({ proposalId, targetPlayerId: player.id });

      assert.deepEqual(await getPlayerMoves(player), ["Home > Away"]);
      assert.equal((await getPlayerMovements(player))[0].tookEffectNextRound, false);
    });

    test("a scheduled transfer is listed only once applied, with the date it was applied", async () => {
      const player = await createPlayer("Scheduled", "Home");

      await duringMatch("Home", async () => {
        const { takesEffectNextRound } = await movePlayerWithPass(player, "Third");
        assert.equal(takesEffectNextRound, true);

        // The worker runs during the round too, and must not apply it yet
        await clubMembershipTransfer.applyScheduledClubTransfers();
        assert.deepEqual(await getPlayerMoves(player), []);
      });
      assert.deepEqual(await getPlayerMoves(player), []);

      const appliedAfter = Date.now();
      await clubMembershipTransfer.applyScheduledClubTransfers();
      const appliedBefore = Date.now();

      assert.deepEqual(await getPlayerMoves(player), ["Home > Third"]);
      const [movement] = await getPlayerMovements(player);
      const transferredAt = Date.parse(movement.transferredAt);
      assert.equal(movement.tookEffectNextRound, true);
      assert.ok(transferredAt >= appliedAfter && transferredAt <= appliedBefore);
    });

    test("a player who moved twice has both transfers, newest first, and limit keeps the newest", async () => {
      const player = await createPlayer("Twice", "Home");
      const otherPlayer = await createPlayer("Between", "Home");
      await movePlayerWithPass(player, "Away");
      await movePlayerWithPass(otherPlayer, "Third");
      await movePlayerWithPass(player, "Third");

      assert.deepEqual(await getPlayerMoves(player), ["Away > Third", "Home > Away"]);

      const movements = await getMovements();
      assert.deepEqual(
        movements.slice(0, 3).map((movement) => movement.player.id),
        [player.id, otherPlayer.id, player.id]
      );
      const transferDates = movements.map((movement) => movement.transferredAt);
      assert.deepEqual(transferDates, [...transferDates].sort().reverse());
      assert.deepEqual(await getMovements("?limit=2"), movements.slice(0, 2));
    });

    test("a deleted account keeps its transfers as retired, and leaving the club is not one", async () => {
      const player = await createPlayer("Deleted", "Home");
      const neverTransferredPlayer = await createPlayer("Never", "Home");
      await movePlayerWithPass(player, "Away");

      const viewerSession = session;
      for (const { userId, email } of [player, neverTransferredPlayer]) {
        session = { user: { id: userId, role: "user", email, hasPlayer: true } };
        const response = await fastify.inject({ method: "DELETE", url: "/users" });
        assert.equal(response.statusCode, 204, response.body);
      }
      session = viewerSession;

      assert.deepEqual(await getPlayerMoves(neverTransferredPlayer), []);
      assert.deepEqual(await getPlayerMoves(player), ["Home > Away"]);
      assert.deepEqual((await getPlayerMovements(player))[0].player, {
        id: player.id,
        name: DELETED_PLAYER_NAME,
        isDeleted: true,
      });
      assert.ok(!JSON.stringify(await getMovements()).includes(player.name));
    });

    test("a deleted account with a scheduled transfer never made it", async () => {
      const player = await createPlayer("Unfinished", "Home");

      await duringMatch("Home", async () => {
        await movePlayerWithPass(player, "Third");
        const viewerSession = session;
        session = {
          user: { id: player.userId, role: "user", email: player.email, hasPlayer: true },
        };
        await fastify.inject({ method: "DELETE", url: "/users" });
        session = viewerSession;
      });
      await clubMembershipTransfer.applyScheduledClubTransfers();

      assert.deepEqual(await getPlayerMoves(player), []);
    });

    test("a soft-deleted club keeps its name in the history", async () => {
      await createClub("Closed");
      const player = await createPlayer("Closing", "Closed");
      await movePlayerWithPass(player, "Home");
      await db
        .update(clubs)
        .set({ deletedAt: new Date() })
        .where(eq(clubs.id, clubIdByName.Closed));

      assert.deepEqual(await getPlayerMoves(player), ["Closed > Home"]);
    });
  }
);
