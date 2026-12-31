import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import type { Cup } from "../../../lib/competitions-api.ts";
import { registerComponentLoader } from "../../../lib/component-test-loader.ts";
import type { ClubRole } from "../../../lib/transfer-api.ts";
import type { ClubRolesData, CupSquadData } from "./management-view.ts";

type TestGlobal = {
  testCupSquad?: CupSquadData;
  testIsOutdated?: boolean;
  testLoadedData?: string[];
  testRoles?: ClubRolesData;
  testSelectedTab?: string;
  testSquadCups?: Cup[];
  testTabLabels?: string[];
};

const testGlobal = globalThis as unknown as TestGlobal;

// The screens are the real ones, without the requests: each hook that loads data only writes down that it was used.
registerComponentLoader({
  "@/components/clubs/management/useClubManagement": `
    const load = (name) => globalThis.testLoadedData.push(name);
    const toContent = (data) => ({
      content: { data, status: "ready" },
      refresh: async () => {},
      reload: () => {},
    });
    const toList = (items) => ({ list: { items, status: "ready" }, reload: () => {} });
    export const useManagementActions = () => ({
      feedback: null,
      getTabAction: () => ({ isBusy: false, runAction: () => {}, runningActionId: null }),
    });
    export const useClubRoles = () => (load("roles"), toContent(globalThis.testRoles));
    export const useClubGifts = () => (load("gifts"), { isOutdated: Boolean(globalThis.testIsOutdated), ...toContent({
      items: [
        {
          id: "vip",
          lots: [
            { expiresAt: null, expiryType: "end_of_next_season", quantity: 4 },
            { expiresAt: null, expiryType: "never", quantity: 8 },
          ],
          name: "VIP 7 dias",
          quantity: 12,
          type: "vip",
        },
        {
          id: "pass",
          lots: [{ expiresAt: null, expiryType: "never", quantity: 3 }],
          name: "Passe guardado",
          quantity: 3,
          type: "transfer_pass",
        },
      ],
      members: globalThis.testRoles.members,
    }) });
    export const useStoreItems = () => (load("store"), toList([
      { coinPrice: 35000, id: "pass", name: "Passe à venda", type: "transfer_pass" },
      { coinPrice: 9000, id: "coin-vip", name: "VIP por moedas", type: "vip" },
      { coinPrice: null, id: "money-vip", name: "VIP por dinheiro", type: "vip" },
    ]));
    export const useClubMovements = () => (load("movements"), toList([]));
    export const useCupSquadEditor = () => (load("squad"), toContent(globalThis.testCupSquad));
    export const useClubSentProposals = () => (load("proposals"), {
      ...toContent({ loadedPagesCount: 1, proposals: [], total: 0 }),
      isLoadingMore: false,
      showMore: () => {},
    });
  `,
  "@/components/clubs/useClub": `
    export const useSquadCups = () => ({
      list: { items: globalThis.testSquadCups, status: "ready" },
      reload: () => {},
    });
  `,
  "@/components/ui/Select": `
    export const Select = ({ options, ...props }) =>
      props["aria-label"] + ": " + options.map(({ label }) => label).join("; ") + "." +
      options.map(({ description }) => "[" + description + "]").join("");
  `,
  "@/components/ui/Tabs": `
    export const Tabs = ({ tabs }) => {
      globalThis.testTabLabels = tabs.map(({ label }) => label);
      return tabs.find(({ value }) => value === globalThis.testSelectedTab).content;
    };
  `,
  "next/image": "export default () => null;",
  "next/link": "export default () => null;",
});
const { ClubManagementTab } = await import("./ClubManagementTab.tsx");

const MEMBERS: ClubRolesData["members"] = [
  { id: "president", name: "Presidenta", role: "president" },
  { id: "vice_president", name: "Vice", role: "vice_president" },
  { id: "director", name: "Diretora", role: "director" },
  { id: "captain", name: "Capitã", role: "captain" },
  { id: "player", name: "Craque", role: "player" },
];

function renderTab(
  selectedTab: string,
  viewerRole: ClubRole,
  {
    cupSquad,
    hasPresident = true,
    squadCupNames = [],
  }: { cupSquad?: CupSquadData; hasPresident?: boolean; squadCupNames?: string[] } = {},
) {
  testGlobal.testCupSquad = cupSquad;
  testGlobal.testLoadedData = [];
  testGlobal.testRoles = {
    members: MEMBERS.filter(({ role }) => hasPresident || role !== "president"),
    viewer: { hasScheduledTransfer: false, id: viewerRole, isVipActive: false, role: viewerRole },
  };
  testGlobal.testSelectedTab = selectedTab;
  testGlobal.testSquadCups = squadCupNames.map((name) => ({ id: name, name, usesSquads: true }));

  const html = renderToStaticMarkup(createElement(ClubManagementTab, {
    clubId: "club-id",
    loadSeasonCompetitions: async () => null,
    refreshClub: async () => {},
    resources: { coins: 40_000, vipsCount: 12 },
    viewerRole,
  }));

  return { html, loadedData: testGlobal.testLoadedData, tabLabels: testGlobal.testTabLabels };
}

function countMatches(html: string, pattern: RegExp): number {
  return [...html.matchAll(pattern)].length;
}

test("shows only the tabs that the role can use, and loads only the open one", () => {
  const leaderTabLabels = ["Cargos", "Itens", "Escalação", "Propostas", "Movimentações"];
  const tabLabelsByRole: [ClubRole, string[]][] = [
    ["president", leaderTabLabels],
    ["vice_president", leaderTabLabels],
    ["director", ["Cargos", "Itens", "Movimentações"]],
    ["captain", ["Cargos", "Movimentações"]],
    ["player", ["Cargos", "Movimentações"]],
  ];

  for (const [viewerRole, expectedTabLabels] of tabLabelsByRole) {
    const { loadedData, tabLabels } = renderTab("roles", viewerRole);

    assert.deepEqual(tabLabels, expectedTabLabels);
    assert.deepEqual(loadedData, ["roles"]);
  }
});

test("the president manages every role except the presidency, which can only be left", () => {
  const { html } = renderTab("roles", "president");

  assert.match(html, />Deixar a presidência</);
  assert.doesNotMatch(html, />Assumir a presidência<|>Deixar o cargo</);
  assert.match(html, /Cargo: Vice-presidente; Diretor; Capitão\./);
  assert.match(html, /Jogador que recebe o cargo: Vice; Diretora; Capitã; Craque\./);
  assert.equal(countMatches(html, />Tirar cargo</g), 3);
});

test("the vice-president manages only the directors and the captains", () => {
  const { html } = renderTab("roles", "vice_president");

  assert.match(html, />Deixar o cargo</);
  assert.match(html, /Cargo: Diretor; Capitão\./);
  assert.match(html, /Jogador que recebe o cargo: Diretora; Capitã; Craque\./);
  assert.match(html, /Tirar o cargo de Diretora/);
  assert.match(html, /Tirar o cargo de Capitã/);
  assert.equal(countMatches(html, />Tirar cargo</g), 2);
});

test("the others only leave their role and claim the presidency", () => {
  for (const viewerRole of ["director", "captain"] as const) {
    const { html } = renderTab("roles", viewerRole);

    assert.match(html, />Deixar o cargo</);
    assert.doesNotMatch(html, /Dar um cargo|Tirar cargo/);
  }

  assert.doesNotMatch(renderTab("roles", "player").html, /Deixar o cargo|Dar um cargo|Tirar cargo/);
});

test("the presidency can only be claimed while the club has no president", () => {
  const takenHtml = renderTab("roles", "player").html;
  assert.match(takenHtml, /O presidente é Presidenta\./);
  assert.match(takenHtml, /<button[^>]* disabled=""[^>]*>Assumir a presidência</);
  assert.match(takenHtml, /Você precisa de um VIP ativo \(agora você não tem\)\./);

  const openHtml = renderTab("roles", "player", { hasPresident: false }).html;
  assert.match(openHtml, /O clube está sem presidente\./);
  assert.match(openHtml, />Assumir a presidência</);
  assert.doesNotMatch(openHtml, /<button[^>]* disabled=""[^>]*>Assumir a presidência</);
});

test("only the president and the vice-president give and buy VIPs", () => {
  for (const viewerRole of ["president", "vice_president"] as const) {
    const { html } = renderTab("gifts", viewerRole);

    assert.match(html, /Item do clube: VIP 7 dias; Passe guardado\./);
    assert.match(html, /Item da loja: Passe à venda; VIP por moedas\./);
  }

  const { html } = renderTab("gifts", "director");
  assert.match(html, /Item do clube: Passe guardado\./);
  assert.match(html, /Item da loja: Passe à venda\./);
});

test("each item that can be given shows when its first lot expires", () => {
  const { html } = renderTab("gifts", "president");

  assert.match(html, /\[12 no clube · x4 vence no fim da próxima temporada\]\[3 no clube · não expira\]/);
});

test("the give form stays on the screen, with a notice, when the items could not be loaded again", () => {
  testGlobal.testIsOutdated = true;
  const { html } = renderTab("gifts", "president");
  testGlobal.testIsOutdated = false;

  assert.match(html, /Não foi possível atualizar os itens\..*Tentar novamente.*Item do clube: VIP 7 dias; Passe guardado\./);
  assert.doesNotMatch(renderTab("gifts", "president").html, /Não foi possível atualizar/);
});

test("the squad shows its rules, and is locked while the club plays the cup", () => {
  const cupSquad: CupSquadData = {
    candidates: MEMBERS,
    isLocked: false,
    squad: { maxPlayers: 11, players: [{ id: "player", name: "Craque" }] },
  };
  const squadCupNames = ["Copa Brazuca"];
  const openHtml = renderTab("cup-squad", "vice_president", { cupSquad, squadCupNames }).html;

  assert.match(openHtml, /O clube pode escalar até 11 jogadores\./);
  assert.match(openHtml, /Sem ninguém escalado, nenhum gol soma ao placar do clube\./);
  assert.match(openHtml, /A escalação não pode mudar enquanto o clube joga pela Copa Brazuca\./);
  assert.match(openHtml, /Escalados: 1 de 11/);
  assert.equal(countMatches(openHtml, /<input[^>]* disabled=""/g), 0);

  const lockedHtml = renderTab("cup-squad", "vice_president", {
    cupSquad: { ...cupSquad, isLocked: true },
    squadCupNames,
  }).html;
  assert.match(lockedHtml, /O clube está jogando pela Copa Brazuca agora\./);
  assert.equal(countMatches(lockedHtml, /<input[^>]* disabled=""/g), MEMBERS.length);

  const fullSquad = { ...cupSquad, squad: { ...cupSquad.squad, maxPlayers: 1 } };
  const fullHtml = renderTab("cup-squad", "vice_president", { cupSquad: fullSquad, squadCupNames }).html;
  assert.equal(countMatches(fullHtml, /<input[^>]* disabled=""/g), MEMBERS.length - 1);

  const customCupHtml = renderTab("cup-squad", "president", { cupSquad, squadCupNames: ["Copa Verão"] }).html;
  assert.match(customCupHtml, /Escalação da Copa Verão/);
  assert.match(customCupHtml, /Na Copa Verão, só os gols de quem está escalado somam/);

  assert.match(
    renderTab("cup-squad", "president").html,
    /A temporada atual ainda não tem uma copa com escalação\./,
  );
});
