import assert from "node:assert/strict";
import { afterEach, mock, test } from "node:test";

import { registerComponentLoader } from "../../lib/component-test-loader.ts";
import { isKickForcedReady } from "../penalty/penaltyDevelopmentOptions.ts";

type TestGlobal = { window?: unknown };

const testGlobal = globalThis as unknown as TestGlobal;

// Without `NEXT_PUBLIC_SERVER_URL`. The other case is in useTrailResult.server.test.ts, because it is only read once.
delete process.env.NEXT_PUBLIC_SERVER_URL;
registerComponentLoader({ "@/lib/gameplay": "export const getGameplayClient = () => { throw new Error('Nothing may be sent'); };" });
const { useTrailResult } = await import("./useTrailResult.ts");
// It uses nothing of React, so it can be called here.
const getResultSource = useTrailResult;

function openPage(search: string) {
  testGlobal.window = { location: { search }, setTimeout };
}

afterEach(() => {
  delete testGlobal.window;
  mock.timers.reset();
});

test("without a server, ?trailOutcome says the result, and nothing is sent", async () => {
  const resultSource = getResultSource();
  assert.equal(resultSource.hasOwnTimeLimit, false);

  for (const outcome of ["goal", "missed"]) {
    openPage(`?trailOutcome=${outcome}`);
    const { result, showInActionBar } = await resultSource.requestResult();
    assert.deepEqual(result, { outcome });
    showInActionBar();
  }

  openPage("?trailOutcome=error");
  await assert.rejects(resultSource.requestResult());
});

test("without a server, ?trailOutcome=timeout never answers", async () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  openPage("?trailOutcome=timeout");
  let hasAnswered = false;
  void getResultSource().requestResult().finally(() => {
    hasAnswered = true;
  });
  mock.timers.tick(60_000);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(hasAnswered, false);
});

test("without a server and an option, the result is a mock one", async () => {
  openPage("?penaltyOutcome=error");
  assert.notEqual((await getResultSource().requestResult()).result.outcome, null);
});

test("?trailReady is only for the trail", () => {
  openPage("?trailReady");
  assert.deepEqual([isKickForcedReady("trail"), isKickForcedReady("penalty")], [true, false]);
});
