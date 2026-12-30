import { useIntegrationServices } from "@/integrationTests/services";
import assert from "node:assert/strict";
import { after, before, beforeEach, mock, test } from "node:test";
import Fastify, { type FastifyInstance } from "fastify";
import { clubMembers } from "@/db/schema";
import {
  createClub,
  createPlayer,
  createSessionCookie,
  readPlayer,
} from "@/integrationTests/fixtures";
import { db } from "@/lib/drizzle";
import { errorHandler } from "@/plugins/errorHandler";
import { protectedRoutes } from "@/plugins/protectedRoutes";
import { publicPlayersRoutes } from "@/routes/players";

const NAME_TAKEN = { status: 409, body: { error: "Player name already taken." } };

interface TestPlayer {
  playerId: string;
  originalName: string;
  cookie: string;
}

let fastify: FastifyInstance;
let player: TestPlayer;
let otherPlayer: TestPlayer;

useIntegrationServices({ now: new Date("2026-03-10T15:30:00.000Z") });

before(async () => {
  fastify = Fastify();
  fastify.setErrorHandler(errorHandler);
  fastify.register(protectedRoutes);
  fastify.register(publicPlayersRoutes);
  await fastify.ready();
});

after(() => fastify.close());

beforeEach(async () => {
  player = await createPlayerWithSession();
  otherPlayer = await createPlayerWithSession();
});

async function createPlayerWithSession(): Promise<TestPlayer> {
  const { playerId, userId } = await createPlayer();
  const { name } = await readPlayer(playerId);

  return { playerId, originalName: name, cookie: await createSessionCookie(userId) };
}

async function renamePlayer({ playerId, cookie }: TestPlayer, playerName: string) {
  const response = await fastify.inject({
    method: "PATCH",
    url: `/players/${playerId}`,
    payload: { playerName },
    headers: { cookie },
  });

  return { playerId, status: response.statusCode, body: response.json() };
}

/**
 * Sends the two requests and only lets them write after both passed the check of the name, so it is
 * always the database that refuses one of them.
 */
async function renameAtTheSameTime(playerName: string, otherPlayerName = playerName) {
  let startWriting = () => {};
  const bothPassedTheCheck = new Promise<void>((resolve) => {
    startWriting = resolve;
  });
  const runQuery = db.$client.query.bind(db.$client) as (
    ...queryArguments: unknown[]
  ) => Promise<unknown>;
  let waitingRequestsCount = 0;
  const queryMock = mock.method(db.$client, "query", (async (...queryArguments: unknown[]) => {
    const { text } = queryArguments[0] as { text: string };

    if (text.startsWith('update "players"')) {
      waitingRequestsCount += 1;

      if (waitingRequestsCount === 2) {
        startWriting();
      }

      await bothPassedTheCheck;
    }

    return runQuery(...queryArguments);
  }) as unknown as typeof db.$client.query);

  const answers = await Promise.all([
    renamePlayer(player, playerName),
    renamePlayer(otherPlayer, otherPlayerName),
  ]);
  queryMock.mock.restore();
  assert.equal(waitingRequestsCount, 2);

  return answers;
}

async function readName({ playerId }: TestPlayer): Promise<string> {
  return (await readPlayer(playerId)).name;
}

test("two players that ask for the same name at the same time: one gets it, the other a 409", async () => {
  const answers = await renameAtTheSameTime("Zico");
  const renamed = answers.filter(({ status }) => status === 200);
  const refused = answers.filter(({ status }) => status !== 200);

  assert.equal(renamed.length, 1);
  assert.equal(renamed[0].body.player.name, "Zico");
  assert.deepEqual(refused, [{ ...NAME_TAKEN, playerId: refused[0].playerId }]);

  // The player that was refused keeps the name, and can still choose another one
  const [renamedPlayer, refusedPlayer] =
    renamed[0].playerId === player.playerId ? [player, otherPlayer] : [otherPlayer, player];
  assert.equal(await readName(renamedPlayer), "Zico");
  assert.equal(await readName(refusedPlayer), refusedPlayer.originalName);
  assert.equal((await renamePlayer(refusedPlayer, "Zico 2")).status, 200);
});

test("one rename after the other gets the same answer", async () => {
  assert.equal((await renamePlayer(player, "Zico")).status, 200);

  assert.deepEqual(await renamePlayer(otherPlayer, "Zico"), {
    ...NAME_TAKEN,
    playerId: otherPlayer.playerId,
  });
  assert.equal(await readName(player), "Zico");
  assert.equal(await readName(otherPlayer), otherPlayer.originalName);
});

test("names that only differ in uppercase letters are the same name, also at the same time", async () => {
  const answers = await renameAtTheSameTime("Gol", "gol");
  const renamed = answers.filter(({ status }) => status === 200);
  const refused = answers.filter(({ status }) => status !== 200);

  assert.equal(renamed.length, 1);
  assert.deepEqual(refused, [{ ...NAME_TAKEN, playerId: refused[0].playerId }]);

  const refusedPlayer = refused[0].playerId === player.playerId ? player : otherPlayer;
  assert.deepEqual(await renamePlayer(refusedPlayer, "GOL"), refused[0]);
  assert.equal(await readName(refusedPlayer), refusedPlayer.originalName);
});

test("a player can change only the uppercase letters of the own name", async () => {
  assert.equal((await renamePlayer(player, "gol")).status, 200);
  assert.equal((await renamePlayer(player, "Gol")).status, 200);
  assert.equal(await readName(player), "Gol");
});

test("the public profile finds the player by the name in any case", async () => {
  const clubId = await createClub("Club");
  await db.insert(clubMembers).values({ clubId, playerId: player.playerId });
  await renamePlayer(player, "Gol");

  const response = await fastify.inject({ method: "GET", url: "/players?playerName=gOL" });

  assert.equal(response.statusCode, 200, response.body);
  assert.equal(response.json().name, "Gol");
});
