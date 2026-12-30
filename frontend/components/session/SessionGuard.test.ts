import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { registerComponentLoader } from "../../lib/component-test-loader.ts";
import type { PlayerSessionStatus } from "../../lib/player-session.ts";

type TestGlobal = { testOpenedPaths?: string[]; testStatus?: PlayerSessionStatus };

const testGlobal = globalThis as unknown as TestGlobal;

// The effects do not run in a static render, so the one of the redirect runs right away.
registerComponentLoader({
  "@/components/create-player/CreatePlayerScreen": `export const CreatePlayerScreen = () => "criar jogador";`,
  "@/components/session/LoginPrompt": `export const LoginPrompt = () => "entrar";`,
  "@/components/session/PlayerSessionProvider": `
    export const usePlayerSession = () => ({ reloadSession: () => {}, status: globalThis.testStatus });
  `,
  "@/components/session/SessionPanel": `export const SessionPanel = ({ children }) => children;`,
  "@/components/ui/Button": `export const Button = ({ children }) => children;`,
  "next/link": `export default ({ children }) => children;`,
  "next/navigation": `
    const router = { replace: (path) => globalThis.testOpenedPaths.push(path) };
    export const useRouter = () => router;
  `,
  react: `export const useEffect = (effect) => { effect(); };`,
});
const { AdminGuard } = await import("./AdminGuard.tsx");
const { SessionGuard } = await import("./SessionGuard.tsx");

function renderGuard(Guard: typeof AdminGuard, status: PlayerSessionStatus) {
  testGlobal.testOpenedPaths = [];
  testGlobal.testStatus = status;

  const html = renderToStaticMarkup(createElement(Guard, null, "conteúdo"));

  return { html, openedPaths: testGlobal.testOpenedPaths };
}

test("an admin goes to the administration, without the game nor the creation of a player", () => {
  const { html, openedPaths } = renderGuard(SessionGuard, "admin");

  assert.deepEqual(openedPaths, ["/admin"]);
  assert.match(html, /Abrindo a administração/);
  assert.doesNotMatch(html, /conteúdo|criar jogador/);

  assert.deepEqual(renderGuard(AdminGuard, "admin"), { html: "conteúdo", openedPaths: [] });
});

test("who is not an admin stays in the game, and does not see the administration", () => {
  const cases: [PlayerSessionStatus, RegExp, RegExp][] = [
    ["ready", /^conteúdo$/, /Esta página não existe/],
    ["withoutPlayer", /^criar jogador$/, /Esta página não existe/],
    ["loggedOut", /^entrar$/, /^entrar$/],
    ["loading", /Carregando/, /Carregando/],
    ["unavailable", /Não foi possível falar com o servidor/, /Não foi possível falar com o servidor/],
    ["mock", /^conteúdo$/, /^conteúdo$/],
  ];

  for (const [status, gameText, administrationText] of cases) {
    const game = renderGuard(SessionGuard, status);
    const administration = renderGuard(AdminGuard, status);

    assert.match(game.html, gameText);
    assert.match(administration.html, administrationText);
    assert.deepEqual([...game.openedPaths, ...administration.openedPaths], []);
  }
});
