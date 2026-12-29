import assert from "node:assert/strict";
import { test } from "node:test";
import { assertThrowawayServices } from "@/integrationTests/testEnvironment";

const DATABASE_URL = "postgresql://postgres@127.0.0.1:5633/throwaway_tests";
const REDIS_URL = "redis://127.0.0.1:6633";

test("accepts a local throwaway database and a local Redis on a spare port", () => {
  assert.doesNotThrow(() =>
    assertThrowawayServices({ databaseUrl: DATABASE_URL, redisUrl: REDIS_URL })
  );
});

test("refuses every other database", () => {
  for (const databaseUrl of [
    undefined,
    "",
    "postgresql://postgres@127.0.0.1:5432/brazucagol",
    "postgresql://postgres@database.example.com:5633/throwaway_tests",
    `${DATABASE_URL}?host=database.example.com`,
  ]) {
    assert.throws(() => assertThrowawayServices({ databaseUrl, redisUrl: REDIS_URL }), /Refused/);
  }
});

test("refuses every other Redis", () => {
  for (const redisUrl of [
    undefined,
    "redis://127.0.0.1",
    "redis://127.0.0.1:6379",
    "redis://redis.example.com:6633",
    `${REDIS_URL}?host=redis.example.com`,
  ]) {
    assert.throws(
      () => assertThrowawayServices({ databaseUrl: DATABASE_URL, redisUrl }),
      /Refused/
    );
  }
});
