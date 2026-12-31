import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";

import { registerComponentLoader } from "../../lib/component-test-loader.ts";
import type { ActionFeedback } from "../../lib/transfer-messages.ts";

type TestGlobal = {
  answerDeleteAccount: () => Promise<void>;
  runAction: (action: () => Promise<ActionFeedback>) => void;
  testSteps: string[];
};

const testGlobal = globalThis as unknown as TestGlobal;

Object.defineProperty(globalThis, "window", {
  configurable: true,
  value: { location: { replace: (path: string) => testGlobal.testSteps.push(`open ${path}`) } },
});

// Before the imports below, because the server URL is only read once.
process.env.NEXT_PUBLIC_SERVER_URL = "http://localhost:3311";
registerComponentLoader({
  "@/components/profile/profileDemoData": `export const demoPlayerProfileData = { playerName: "Mock" };`,
  "@/components/session/PlayerSessionProvider": `
    export const usePlayerSession = () => ({ reloadSession: () => { globalThis.testSteps.push("reload session"); } });
  `,
  "@/components/session/usePlayerProfile": `
    export const usePlayerProfile = (toItem) => ({
      list: { items: [toItem({ name: "Canhotinha10" })], status: "ready" },
      reload: () => {},
    });
  `,
  "@/components/session/useServerAction": `
    export const useServerAction = () => ({
      feedback: null,
      run: (actionId, action) => globalThis.runAction(action),
      runningActionId: null,
    });
  `,
  "@/lib/account-api": `
    export const accountApi = {
      deleteAccount: () => {
        globalThis.testSteps.push("delete account");
        return globalThis.answerDeleteAccount();
      },
    };
  `,
  "@/lib/log-out": `export const logOut = async () => { globalThis.testSteps.push("log out"); return false; };`,
});
const { ApiError, NO_RESPONSE_STATUS } = await import("../../lib/api-client.ts");
const { useDeleteAccount } = await import("./useDeleteAccount.ts");

beforeEach(() => {
  testGlobal.testSteps = [];
});

async function deleteAccount(answer: () => Promise<void>) {
  testGlobal.answerDeleteAccount = answer;
  const feedback = await new Promise<ActionFeedback>((resolve, reject) => {
    testGlobal.runAction = (action) => void action().then(resolve, reject);
    useDeleteAccount().deleteAccount(() => testGlobal.testSteps.push("simulated"));
  });

  return { feedback, steps: testGlobal.testSteps };
}

test("a deleted account is logged out and goes to the login page, even when the logout fails", async () => {
  const { feedback, steps } = await deleteAccount(async () => {});

  assert.equal(feedback.tone, "success");
  assert.deepEqual(steps, ["delete account", "log out", "open /entrar"]);
});

test("a failure keeps the player in the game, to try again", async () => {
  const cases: [number, string][] = [
    [500, "Não foi possível excluir a conta."],
    [404, "Não foi possível excluir a conta."],
    [NO_RESPONSE_STATUS, "Não foi possível falar com o servidor."],
  ];

  for (const [status, text] of cases) {
    testGlobal.testSteps = [];
    const { feedback, steps } = await deleteAccount(() =>
      Promise.reject(new ApiError({ serverMessage: "internal", status })),
    );

    assert.deepEqual(feedback, { text, tone: "error" });
    assert.deepEqual(steps, ["delete account"]);
  }
});

test("a session that ended asks for the login, also after an answer that did not arrive", async () => {
  const { feedback, steps } = await deleteAccount(() =>
    Promise.reject(new ApiError({ serverMessage: "Unauthorized", status: 401 })),
  );

  assert.deepEqual(feedback, { text: "Sua sessão terminou. Entre novamente.", tone: "error" });
  assert.deepEqual(steps, ["delete account", "reload session"]);
});
