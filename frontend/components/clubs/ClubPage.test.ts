import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { registerComponentLoader } from "../../lib/component-test-loader.ts";
import type { ClubSummary } from "./club-view.ts";

type TestGlobal = {
  testClub?: ClubSummary;
  testLoadedData?: string[];
  testSelectedTab?: string;
  testTabLabels?: string[];
  testViewerRole?: string | null;
};

const testGlobal = globalThis as unknown as TestGlobal;

// The page is the real one, without the requests: each hook that loads data only writes down that it was used.
registerComponentLoader({
  "@/components/clubs/management/ClubManagementTab": `
    export const ClubManagementTab = ({ resources, viewerRole }) => \`gestão: \${viewerRole}, \${resources.coins} moedas\`;
  `,
  "@/components/clubs/useClub": `
    const createHook = (name, items) => () => {
      globalThis.testLoadedData.push(name);
      return { list: { items, status: "ready" }, reload: () => {} };
    };
    export const useClub = () => ({ content: { data: globalThis.testClub, status: "ready" }, refresh: async () => {}, reload: () => {} });
    export const useViewerClubRole = () => ({
      list: { items: [globalThis.testViewerRole], status: "ready" },
      reload: () => {},
    });
    export const useClubCupSquad = createHook("squad", [{ maxPlayers: 11, players: [{ id: "player-id", name: "Craque" }] }]);
    export const useClubItems = createHook("items", [{ id: "item-id", name: "VIP 7 dias", quantity: 3 }]);
    export const useClubMembers = createHook("members", []);
    export const useClubSeason = createHook("season", []);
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
const { ClubPage } = await import("./ClubPage.tsx");

const CLUB: ClubSummary = {
  colors: [],
  division: null,
  id: "club-id",
  membersCount: 1,
  name: "Aurora Paulista",
  region: null,
  resources: { coins: 1500, vipsCount: 2 },
  stadium: null,
};
const VISITOR_TAB_LABELS = ["Elenco", "Temporada", "Copa Brazuca", "Cofre"];
const MEMBER_TAB_LABELS = [...VISITOR_TAB_LABELS, "Gestão"];

function renderTab(selectedTab: string, viewerRole: string | null) {
  const isMember = viewerRole !== null;

  testGlobal.testClub = { ...CLUB, resources: isMember ? CLUB.resources : null };
  testGlobal.testLoadedData = [];
  testGlobal.testSelectedTab = selectedTab;
  testGlobal.testViewerRole = viewerRole;

  const html = renderToStaticMarkup(createElement(ClubPage, { clubId: CLUB.id }));

  return { html, loadedData: testGlobal.testLoadedData, tabLabels: testGlobal.testTabLabels };
}

test("who is not a member sees why the squad and the coffer are closed, and nothing of them is requested", () => {
  const squadTab = renderTab("cup-squad", null);
  const resourcesTab = renderTab("resources", null);

  assert.deepEqual(squadTab.tabLabels, VISITOR_TAB_LABELS);
  assert.match(squadTab.html, /Só os jogadores do clube podem ver a escalação da copa\./);
  assert.deepEqual(squadTab.loadedData, []);

  assert.deepEqual(resourcesTab.tabLabels, VISITOR_TAB_LABELS);
  assert.match(resourcesTab.html, /Só os jogadores do clube podem ver o cofre/);
  assert.doesNotMatch(resourcesTab.html, /Moedas/);
  assert.deepEqual(resourcesTab.loadedData, []);
});

test("a common player of the club sees the squad and the coins, but the items are not requested", () => {
  const squadTab = renderTab("cup-squad", "player");
  const resourcesTab = renderTab("resources", "player");

  assert.deepEqual(squadTab.tabLabels, MEMBER_TAB_LABELS);
  assert.match(squadTab.html, /Craque/);
  assert.deepEqual(squadTab.loadedData, ["squad"]);

  assert.match(resourcesTab.html, /1\.500/);
  assert.match(resourcesTab.html, /Só o presidente, o vice-presidente e os diretores podem ver os itens do clube\./);
  assert.deepEqual(resourcesTab.loadedData, []);
});

test("who leads the club sees its items", () => {
  for (const viewerRole of ["president", "vice_president", "director"]) {
    const { html, loadedData } = renderTab("resources", viewerRole);

    assert.match(html, /VIP 7 dias/);
    assert.deepEqual(loadedData, ["items"]);
  }
});

test("every member can open the management, with its own role", () => {
  for (const viewerRole of ["president", "vice_president", "director", "captain", "player"]) {
    const { html, tabLabels } = renderTab("management", viewerRole);

    assert.deepEqual(tabLabels, MEMBER_TAB_LABELS);
    assert.match(html, new RegExp(`gestão: ${viewerRole}, 1500 moedas`));
  }
});
