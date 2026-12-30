import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import type { ActiveChatMute, AdminChatMessage, FoundPlayer } from "../../../lib/admin-chat-api.ts";
import { registerComponentLoader } from "../../../lib/component-test-loader.ts";
import type { AdminListState } from "../useAdminList.ts";

type TestListState = Partial<AdminListState<ActiveChatMute | AdminChatMessage | FoundPlayer>>;

const testGlobal = globalThis as unknown as { testListStates: Record<string, TestListState> };

// The screen is the real one, without the requests.
registerComponentLoader({
  "@/components/admin/useAdminList": `
    export const useAdminList = (loadListStart, failureMessage) => ({
      hasMore: false,
      isLoadingMore: false,
      isOutdated: false,
      list: { items: [], status: "ready" },
      refresh: async () => {},
      reload: () => {},
      showMore: () => {},
      ...globalThis.testListStates[failureMessage],
    });
  `,
  "@/components/session/PlayerSessionProvider": `
    export const usePlayerSession = () => ({ reloadSession: () => {} });
  `,
  "@/components/switch-club/switch-club-data": "export const availableTransferClubs = [];",
  "next/image": "export default () => null;",
});
const { ChatModeration } = await import("./ChatModeration.tsx");
const { FoundPlayersList } = await import("./PlayerModeration.tsx");

const MESSAGES = "Não foi possível carregar as mensagens.";
const MUTES = "Não foi possível carregar os jogadores silenciados.";
const PLAYERS = "Não foi possível buscar os jogadores.";
const PLAYER = { id: "player-id", name: "Canhotinha10" };
const MESSAGE: AdminChatMessage = {
  body: "<b>Oi</b>",
  club: null,
  createdAt: "2026-12-29T01:30:00.000Z",
  id: "message-id",
  isDeleted: false,
  scope: "global",
  sender: PLAYER,
};

beforeEach(() => {
  testGlobal.testListStates = {};
});

function renderPanel(): string {
  return renderToStaticMarkup(createElement(ChatModeration));
}

test("only a message that was not deleted can be deleted, and its text is never HTML", () => {
  testGlobal.testListStates[MESSAGES] = {
    list: {
      items: [MESSAGE, { ...MESSAGE, body: "Já apagada", id: "deleted-id", isDeleted: true }],
      status: "ready",
    },
  };
  const html = renderPanel();

  assert.equal(html.match(/>Apagar</g)?.length, 1);
  assert.match(html, /&lt;b&gt;Oi&lt;\/b&gt;<\/p>/);
  assert.match(html, />Apagada<\/span>.*Já apagada/);
});

test("each list says that it is loading, empty, or that it failed", () => {
  assert.match(renderPanel(), /Nenhuma mensagem ainda\..*Nenhum jogador silenciado agora\./);

  testGlobal.testListStates = { [MESSAGES]: { list: { status: "loading" } }, [MUTES]: { list: { status: "loading" } } };
  assert.equal(renderPanel().match(/Carregando\.\.\./g)?.length, 2);

  testGlobal.testListStates = {
    [MESSAGES]: { list: { failure: { isSessionRefused: false, message: MESSAGES }, status: "failed" } },
    [MUTES]: { list: { failure: { isSessionRefused: false, message: MUTES }, status: "failed" } },
  };
  const html = renderPanel();
  assert.ok(html.includes(MESSAGES) && html.includes(MUTES));
  assert.equal(html.match(/Tentar novamente/g)?.length, 2);
});

test("asks for more only when there is more, and offers to try again when that failed", () => {
  const list: TestListState["list"] = { items: [MESSAGE], status: "ready" };

  testGlobal.testListStates[MESSAGES] = { list };
  assert.doesNotMatch(renderPanel(), /Ver mensagens mais antigas/);

  testGlobal.testListStates[MESSAGES] = { hasMore: true, list };
  assert.match(renderPanel(), /Ver mensagens mais antigas/);

  testGlobal.testListStates[MESSAGES] = { hasMore: true, isOutdated: true, list };
  assert.match(renderPanel(), /Canhotinha10.*Não foi possível atualizar as mensagens\..*Tentar novamente/);
});

test("shows until when, why and by whom a player is muted, with the button that ends it", () => {
  testGlobal.testListStates[MUTES] = {
    list: {
      items: [
        {
          chatMutedBy: { name: "Moderadora" },
          chatMutedUntil: "2026-12-29T01:30:00.000Z",
          chatMuteReason: "Propaganda",
          player: PLAYER,
        },
      ],
      status: "ready",
    },
  };

  assert.match(
    renderPanel(),
    /Canhotinha10.*Até 28\/12\/2026, 22:30 \(Brasília\).*Motivo: Propaganda.*Silenciado por Moderadora.*Tirar o silêncio</,
  );
});

test("a player without a club can be muted and unmuted too", () => {
  testGlobal.testListStates[PLAYERS] = { list: { items: [{ ...PLAYER, club: null }], status: "ready" } };
  const html = renderToStaticMarkup(
    createElement(FoundPlayersList, {
      playerActions: { isBusy: false, onMute: () => {}, onUnmute: () => {}, runningActionId: null },
      search: "canhotinha",
    }),
  );

  assert.match(html, /Canhotinha10.*Sem clube.*>Silenciar<.*>Tirar o silêncio</);
});
