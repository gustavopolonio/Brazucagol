import assert from "node:assert/strict";
import { test } from "node:test";

import { ApiError } from "./api-client.ts";
import { keepLastData } from "./keep-last-data.ts";

function createLoad(results: (Error | string)[]) {
  return keepLastData(async () => {
    const result = results.shift();

    if (typeof result !== "string") {
      throw result;
    }

    return result;
  });
}

const { signal } = new AbortController();
const SERVER_ERROR = new ApiError({ serverMessage: null, status: 500 });

test("keeps what was loaded when it fails after that", async () => {
  const load = createLoad(["first", SERVER_ERROR, SERVER_ERROR, "second"]);

  assert.deepEqual(await load(signal), { data: "first", isOutdated: false });
  assert.deepEqual(await load(signal), { data: "first", isOutdated: true });
  assert.deepEqual(await load(signal), { data: "first", isOutdated: true });
  assert.deepEqual(await load(signal), { data: "second", isOutdated: false });
});

test("the first failure is a failure", async () => {
  await assert.rejects(createLoad([SERVER_ERROR])(signal), SERVER_ERROR);
});

test("a refused session is a failure even with loaded data", async () => {
  for (const status of [401, 403]) {
    const refusal = new ApiError({ serverMessage: null, status });
    const load = createLoad(["first", refusal]);
    await load(signal);

    await assert.rejects(load(signal), refusal);
  }
});
