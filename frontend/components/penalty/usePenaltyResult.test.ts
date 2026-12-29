import assert from "node:assert/strict";
import { register } from "node:module";
import { afterEach, beforeEach, test } from "node:test";

import type { GameplayClient } from "../../lib/gameplay-client.ts";
import type { ManualGoalActionType } from "../../lib/socket-events.ts";
import type { KickActionId } from "./penaltyKickTypes.ts";
import type { PenaltyResultSource } from "./penaltyResult.ts";

type TestGlobal = { testGameplayClient?: Pick<GameplayClient, "attemptGoal">; window?: unknown };

const testGlobal = globalThis as unknown as TestGlobal;
const KICK_ACTION_IDS: KickActionId[] = ["penalty", "free_kick"];
const FAKE_GAMEPLAY_MODULE = "data:text/javascript,export const getGameplayClient = () => globalThis.testGameplayClient;";

// Node does not know the "@/" imports of the app. The query goes on to the imports of a module, so each test loads its own
// copy of all of them: the server URL is only read once per copy.
const resolverSource = `
  export function resolve(specifier, context, nextResolve) {
    if (specifier === "@/lib/gameplay") return { url: ${JSON.stringify(FAKE_GAMEPLAY_MODULE)}, shortCircuit: true };
    if (!specifier.startsWith("@/") && !specifier.startsWith(".")) return nextResolve(specifier, context);
    const url = specifier.startsWith("@/")
      ? new URL(specifier.slice(2), ${JSON.stringify(new URL("../../", import.meta.url).href)})
      : new URL(specifier, context.parentURL);
    if (!url.pathname.endsWith(".ts")) url.pathname += ".ts";
    url.search ||= new URL(context.parentURL).search;
    return nextResolve(url.href, context);
  }
`;
register(`data:text/javascript,${encodeURIComponent(resolverSource)}`);

async function loadResultSource(serverUrl: string): Promise<PenaltyResultSource> {
  process.env.NEXT_PUBLIC_SERVER_URL = serverUrl;
  const hookModule = await import(`./usePenaltyResult.ts?serverUrl=${encodeURIComponent(serverUrl)}`);
  // It uses nothing of React, so it can be called here.
  const getResultSource: () => PenaltyResultSource = hookModule.usePenaltyResult;
  return getResultSource();
}

let attempts: ManualGoalActionType[] = [];
const previousServerUrl = process.env.NEXT_PUBLIC_SERVER_URL;

beforeEach(() => {
  attempts = [];
  testGlobal.testGameplayClient = {
    attemptGoal: async (actionType) => {
      attempts.push(actionType);
      return { status: "cooldown_unavailable" };
    },
  };
  testGlobal.window = { location: { search: "?penaltyOutcome=goal&freeKickOutcome=goal" }, setTimeout };
});

afterEach(() => {
  delete testGlobal.testGameplayClient;
  delete testGlobal.window;
  if (previousServerUrl === undefined) delete process.env.NEXT_PUBLIC_SERVER_URL;
  else process.env.NEXT_PUBLIC_SERVER_URL = previousServerUrl;
});

test("with a server, the penalty and the free kick get their result from it, whatever the development options say", async () => {
  const resultSource = await loadResultSource("http://localhost:3311");
  assert.equal(resultSource.hasOwnTimeLimit, true);
  for (const actionId of KICK_ACTION_IDS) assert.equal((await resultSource.requestResult(actionId)).outcome, null);
  assert.deepEqual(attempts, KICK_ACTION_IDS);
});

test("without a server, the penalty and the free kick get a mock result, and nothing is sent", async () => {
  const resultSource = await loadResultSource("");
  assert.equal(resultSource.hasOwnTimeLimit, false);
  for (const actionId of KICK_ACTION_IDS) assert.deepEqual(await resultSource.requestResult(actionId), { outcome: "goal" });
  assert.deepEqual(attempts, []);
});
