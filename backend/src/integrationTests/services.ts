import "@/integrationTests/setup";
import assert from "node:assert/strict";
import { setImmediate as waitForImmediate } from "node:timers/promises";
import { after, afterEach, beforeEach, mock } from "node:test";
import { sql } from "drizzle-orm";
import { seedLookupTables } from "@/integrationTests/fixtures";
import { db } from "@/lib/drizzle";
import { redisClient } from "@/lib/redis";
import { AUTO_GOAL_SCHEDULE_KEY } from "@/redis/keys/gameplayPresence";

const THROWAWAY_REDIS_MARKER_KEY = "throwaway:integration_tests";

// A Redis has no name to check, so one with data is only erased when these tests put the data there
async function resetRedis(): Promise<void> {
  const [keysCount, hasMarker] = await Promise.all([
    redisClient.dbsize(),
    redisClient.exists(THROWAWAY_REDIS_MARKER_KEY),
  ]);

  if (keysCount > 0 && !hasMarker) {
    throw new Error("Refused: the Redis has data that does not come from the integration tests.");
  }

  await redisClient.multi().flushdb().set(THROWAWAY_REDIS_MARKER_KEY, "1").exec();
}

async function resetDatabase(): Promise<void> {
  const { rows } = await db.execute<{ tableName: string }>(
    sql`select quote_ident(tablename) as "tableName" from pg_tables where schemaname = 'public'`
  );

  await db.execute(
    sql.raw(`truncate ${rows.map((row) => row.tableName).join(", ")} restart identity cascade`)
  );
  await seedLookupTables();
}

/**
 * Registers the hooks of an integration test file: each test starts with empty services (only the lookup
 * tables are filled) and with the clock stopped at `now`. Only `Date` is replaced, so the timers of the
 * database and Redis clients still work. Expirations inside Redis follow the clock of the
 * server: tests delete the key instead of waiting for it.
 */
export function useIntegrationServices({ now }: { now: Date }): void {
  beforeEach(async () => {
    await resetRedis();
    await resetDatabase();
    mock.method(console, "log", () => {});
    mock.timers.enable({ apis: ["Date"], now });
  });

  afterEach(() => {
    mock.timers.reset();
    mock.restoreAll();
  });

  after(async () => {
    await redisClient.quit();
    await db.$client.end();
  });
}

/**
 * Worker modules start themselves when they are imported. Here the first tick fails at its first query
 * and the next ones are never scheduled, so each test decides when the worker runs.
 */
export async function importWithoutStartingWorker<WorkerModule>(
  importWorker: () => Promise<WorkerModule>
): Promise<WorkerModule> {
  const failFirstTick = () => {
    throw new Error("Worker ticks are disabled while the module is imported.");
  };
  const importMocks = [
    mock.method(globalThis, "setInterval", () => undefined),
    mock.method(console, "error", () => {}),
    mock.method(db, "transaction", failFirstTick),
    mock.method(db, "select", failFirstTick),
    mock.method(redisClient, "zrangebyscore", failFirstTick),
    mock.method(redisClient, "zrevrange", failFirstTick),
  ];

  try {
    const workerModule = await importWorker();
    await waitForImmediate();
    return workerModule;
  } finally {
    importMocks.forEach((importMock) => importMock.mock.restore());
  }
}

/**
 * Runs `publishMessages` and returns what it published in the channel. It never waits for a message:
 * Redis answers the unsubscribe after delivering everything published before it.
 */
export async function collectPublishedMessages(
  channel: string,
  publishMessages: () => Promise<void>
): Promise<unknown[]> {
  const messages: unknown[] = [];
  const subscriber = redisClient.duplicate();

  try {
    subscriber.on("message", (_channel, message) => messages.push(JSON.parse(message)));
    await subscriber.subscribe(channel);
    await publishMessages();
    await subscriber.unsubscribe(channel);
    return messages;
  } finally {
    subscriber.disconnect();
  }
}

/**
 * A VIP player given a standard cooldown by mistake would have it shortened right after by the VIP cap,
 * hiding the mistake. Call it before the action, and the returned function after it.
 */
export function watchVipCap(): { assertNotUsed: () => void } {
  const evalSpy = mock.method(redisClient, "eval");

  return {
    assertNotUsed: () => {
      const capCalls = evalSpy.mock.calls.filter(
        (call) => (call.arguments as unknown[])[2] === AUTO_GOAL_SCHEDULE_KEY
      );
      assert.equal(
        capCalls.length,
        0,
        "The cooldown was created too long and shortened afterwards."
      );
    },
  };
}
