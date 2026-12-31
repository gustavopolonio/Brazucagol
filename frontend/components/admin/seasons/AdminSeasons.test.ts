import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import type { AdminSeason, SeasonCompetition } from "../../../lib/admin-seasons-api.ts";
import { registerComponentLoader } from "../../../lib/component-test-loader.ts";
import type { AdminListState } from "../useAdminList.ts";

const testGlobal = globalThis as unknown as { testListState: Partial<AdminListState<AdminSeason>> };

// The screen is the real one, without the requests.
registerComponentLoader({
  "@/components/admin/useAdminList": `
    export const useAdminList = () => ({
      hasMore: false,
      isLoadingMore: false,
      isOutdated: false,
      list: { items: [], status: "ready" },
      refresh: async () => {},
      reload: () => {},
      showMore: () => {},
      ...globalThis.testListState,
    });
  `,
  "@/components/session/PlayerSessionProvider": `
    export const usePlayerSession = () => ({ reloadSession: () => {} });
  `,
  "@/components/switch-club/switch-club-data": "export const availableTransferClubs = [];",
  "next/image": "export default () => null;",
});
const { AdminSeasons } = await import("./AdminSeasons.tsx");
const { createCup } = await import("./NewCupForm.tsx");

const LEAGUE: SeasonCompetition = {
  cupRules: null,
  finishedMatches: 0,
  id: "league-id",
  name: "Campeonato Brasileiro",
  status: "draft",
  totalMatches: 1520,
  type: "league",
};
const CUP: SeasonCompetition = {
  ...LEAGUE,
  cupRules: { prizes: [{ coins: 500, vipQuantity: 0 }], repeatInNextSeason: true, usesSquads: false },
  id: "cup-id",
  name: "Copa <b>",
  totalMatches: 79,
  type: "cup",
};
const DRAFT: AdminSeason = {
  competitions: [LEAGUE, CUP],
  endsAt: null,
  id: "season-id",
  name: "2026/2027",
  nextSeasonId: null,
  startsAt: null,
  status: "draft",
};

beforeEach(() => {
  testGlobal.testListState = {};
});

function renderSeasons(...items: AdminSeason[]): string {
  testGlobal.testListState = { list: { items, status: "ready" } };

  return renderToStaticMarkup(createElement(AdminSeasons));
}

test("says that it is loading, empty, or that it failed", () => {
  assert.match(renderSeasons(), /Nenhuma temporada criada ainda\./);

  testGlobal.testListState = { list: { status: "loading" } };
  assert.match(renderToStaticMarkup(createElement(AdminSeasons)), /Carregando\.\.\./);

  testGlobal.testListState = {
    list: { failure: { isSessionRefused: false, message: "Não foi possível carregar as temporadas." }, status: "failed" },
  };
  assert.match(renderToStaticMarkup(createElement(AdminSeasons)), /Não foi possível carregar.*Tentar novamente/);
});

test("shows a draft with its competitions, the rules of the cup and what can be done", () => {
  const html = renderSeasons(DRAFT);

  assert.match(html, /Rascunho.*Temporada 2026\/2027.*Sem datas/);
  assert.match(html, /Copa &lt;b&gt;.*Campeão: 500 moedas.*Repete na próxima temporada/);
  assert.match(html, />Editar regras<.*>Criar copa<.*>Marcar início<.*>Apagar temporada</);
  assert.equal(html.match(/>Apagar</g)?.length, 2);
  assert.doesNotMatch(html, /Criar liga|Cancelar início|Criar próxima temporada/);
});

test("a season that waits for the first round can have its start changed or cancelled, and nothing is deleted", () => {
  const html = renderSeasons({
    ...DRAFT,
    competitions: [{ ...LEAGUE, status: "scheduled" }],
    endsAt: "2027-03-01T22:00:00.000Z",
    startsAt: "2027-01-10T22:00:00.000Z",
    status: "scheduled",
  });

  assert.match(html, />Mudar início<.*>Cancelar início</);
  assert.doesNotMatch(html, /Apagar|Criar/);
});

test("a cup is created once, and its repetition is a second request only when it is not the default", async () => {
  const requests: string[] = [];
  const api = {
    createCup: async () => {
      requests.push("create");

      return "cup-id";
    },
    editCupRules: async (seasonId: string, cupId: string, changedRules: object) => {
      requests.push(`edit ${seasonId} ${cupId} ${JSON.stringify(changedRules)}`);
    },
  };

  assert.equal(await createCup(api, "season-id", { name: "Copa A" }, null), "Copa criada: Copa A.");
  assert.equal(await createCup(api, "season-id", { name: "Copa B" }, true), "Copa criada: Copa B.");
  assert.deepEqual(requests, ["create", "create", 'edit season-id cup-id {"repeatInNextSeason":true}']);
});

test("a cup that was created is never told as a failure, even when its repetition was not saved", async () => {
  const editCupRules = async () => {
    throw new Error("No response");
  };

  for (const cupId of ["cup-id", null]) {
    const text = await createCup({ createCup: async () => cupId, editCupRules }, "season-id", { name: "Copa A" }, true);

    assert.match(text, /^Copa criada: Copa A\. Mas não foi possível salvar que ela repete/);
  }
});
