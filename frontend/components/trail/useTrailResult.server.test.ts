import assert from "node:assert/strict";
import { test } from "node:test";

import { registerComponentLoader } from "../../lib/component-test-loader.ts";

type TestGlobal = { testCalls?: unknown[]; window?: unknown };

const testGlobal = globalThis as unknown as TestGlobal;

// The other case is in useTrailResult.mock.test.ts, because the server URL is only read once.
process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:3311";
registerComponentLoader({
  "@/lib/gameplay": `
    const gameplayClient = {
      attemptGoal: async (...values) => {
        globalThis.testCalls.push(["attemptGoal", ...values]);
        return { status: "cooldown_unavailable" };
      },
      showOutcome: (...values) => globalThis.testCalls.push(["showOutcome", ...values]),
    };
    export const getGameplayClient = () => gameplayClient;
  `,
});
const { isKickForcedReady } = await import("../penalty/penaltyDevelopmentOptions.ts");
const { useTrailResult } = await import("./useTrailResult.ts");
const getResultSource = useTrailResult;

test("with a server, the result comes from it, whatever the development options say", async () => {
  testGlobal.testCalls = [];
  testGlobal.window = { location: { search: "?trailReady&trailOutcome=goal" }, setTimeout };
  const resultSource = getResultSource();
  assert.equal(resultSource.hasOwnTimeLimit, true);
  assert.equal(isKickForcedReady("trail"), false);

  const { result, showInActionBar } = await resultSource.requestResult();
  assert.equal(result.outcome, null);
  assert.deepEqual(testGlobal.testCalls, [["attemptGoal", "trail", { isShownByCaller: true }]]);

  showInActionBar();
  assert.deepEqual(testGlobal.testCalls[1], ["showOutcome", "trail", { status: "cooldown_unavailable" }]);
});
