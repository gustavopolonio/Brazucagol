import assert from "node:assert/strict";
import { test } from "node:test";

import { registerComponentLoader } from "../../lib/component-test-loader.ts";
import type { ActionFeedback } from "../../lib/transfer-messages.ts";

type TestGlobal = {
  answerCreatePlayer?: () => Promise<boolean | null>;
  reloadSessionCount?: number;
  runAction?: (action: () => Promise<ActionFeedback>, refresh: () => Promise<void>) => void;
};

const testGlobal = globalThis as unknown as TestGlobal;

// Before the imports below, because the server URL is only read once.
process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:3311";
registerComponentLoader({
  "@/components/session/PlayerSessionProvider": `
    export const usePlayerSession = () => ({ reloadSession: () => { globalThis.reloadSessionCount += 1; } });
  `,
  "@/components/session/useServerAction": `
    export const useServerAction = (refresh) => ({
      feedback: null,
      run: (actionId, action) => globalThis.runAction(action, refresh),
      runningActionId: null,
    });
  `,
  "@/components/session/useServerList": `
    export const useServerList = () => ({ list: { status: "loading" }, reload: () => {} });
  `,
  "@/lib/create-player-api": `
    export const createPlayerApi = { createPlayer: () => globalThis.answerCreatePlayer() };
  `,
});
const { ApiError } = await import("../../lib/api-client.ts");
const { useCreatePlayer } = await import("./useCreatePlayer.ts");
const getCreatePlayer = useCreatePlayer;

async function createPlayer(answerCreatePlayer: () => Promise<boolean | null>) {
  let feedback: Promise<ActionFeedback> | undefined;
  let step: string | undefined;

  testGlobal.answerCreatePlayer = answerCreatePlayer;
  testGlobal.reloadSessionCount = 0;
  testGlobal.runAction = (action, refresh) => {
    feedback = action().then(async (actionFeedback) => {
      await refresh();
      return actionFeedback;
    });
  };
  getCreatePlayer().createPlayer({ clubId: "aurora-id", playerName: "Canhotinha10" }, (answerStep) => {
    step = answerStep;
  });

  return { feedback: await feedback, reloadSessionCount: testGlobal.reloadSessionCount, step };
}

test("tells a new player about the free pass, and waits for the player to open the game", async () => {
  const cases: [boolean | null, RegExp][] = [
    [true, /Você ganhou 1 Passe/],
    [false, /você começa sem ele/],
    [null, /Veja no inventário/],
  ];

  for (const [isFreeTransferPassGranted, text] of cases) {
    const { feedback, reloadSessionCount, step } = await createPlayer(async () => isFreeTransferPassGranted);

    assert.equal(step, "created");
    assert.equal(feedback?.tone, "success");
    assert.match(feedback?.text ?? "", text);
    assert.equal(reloadSessionCount, 0);
  }
});

test("loads the session again after a refusal, because the player may exist", async () => {
  const cases: [string, number, string][] = [
    ["Player already created for this account.", 409, "created"],
    ["Player name already taken.", 409, "nickname"],
    ["Unexpected error", 500, "review"],
  ];

  for (const [serverMessage, status, expectedStep] of cases) {
    const { reloadSessionCount, step } = await createPlayer(async () => {
      throw new ApiError({ serverMessage, status });
    });

    assert.equal(step, expectedStep);
    assert.equal(reloadSessionCount, 1);
  }
});
