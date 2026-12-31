import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { registerComponentLoader } from "../../lib/component-test-loader.ts";
import type { PlayerInvite } from "../../lib/invite-api.ts";
import type { ServerData } from "../../lib/server-list.ts";

type TestGlobal = { testCanShare?: boolean; testContent?: ServerData<PlayerInvite> };

const testGlobal = globalThis as unknown as TestGlobal;
const INVITE: PlayerInvite = { code: "23456789ABCD", invitedCount: 3, maxRewards: 10, rewardedCount: 3 };

// The page is the real one, without the requests and the browser.
registerComponentLoader({
  "@/components/invite/useInvite": `
    export const useInvite = () => ({ content: globalThis.testContent, reload: () => {} });
    export const useInviteLink = (code) => ({
      canShare: globalThis.testCanShare,
      copy: () => {},
      feedback: null,
      link: \`https://app.test/?ref=\${code}\`,
      share: () => {},
    });
  `,
  "next/link": "export default ({ children, href }) => `${children} (${href})`;",
});
const { InvitePage } = await import("./InvitePage.tsx");

function renderPage(content: ServerData<PlayerInvite>, canShare = false) {
  testGlobal.testCanShare = canShare;
  testGlobal.testContent = content;

  return renderToStaticMarkup(createElement(InvitePage));
}

test("shows the link of the player, how many rewards there were and what each one is", () => {
  const html = renderPage({ data: INVITE, status: "ready" });

  assert.match(html, /value="https:\/\/app\.test\/\?ref=23456789ABCD"/);
  assert.match(html, /Copiar link/);
  assert.match(html, /3 de 10 recompensas/);
  assert.match(html, /width:30%/);
  assert.match(html, /3 amigos entraram pelo seu link\./);
  assert.match(html, /1 VIP de 24 horas/);
  assert.match(html, /Compartilhe o seu jogador no Instagram \(\/compartilhar\)/);
});

test("the button to share is only in the browsers that have it", () => {
  assert.doesNotMatch(renderPage({ data: INVITE, status: "ready" }), /Compartilhar/);
  assert.match(renderPage({ data: INVITE, status: "ready" }, true), /Compartilhar/);
});

test("before the first friend the link is already there", () => {
  const html = renderPage({ data: { ...INVITE, invitedCount: 0, rewardedCount: 0 }, status: "ready" });

  assert.match(html, /0 de 10 recompensas.*Nenhum amigo entrou pelo seu link ainda\./);
  assert.match(html, /Copiar link/);
});

test("says that the invite is loading, or why it could not be loaded", () => {
  assert.match(renderPage({ status: "loading" }), /Carregando\.\.\./);

  const failedHtml = renderPage({
    failure: { isSessionRefused: false, message: "Não foi possível carregar o seu convite." },
    status: "failed",
  });

  assert.match(failedHtml, /Não foi possível carregar o seu convite\..*Tentar novamente/);
  assert.doesNotMatch(failedHtml, /recompensas|Copiar link/);
});
