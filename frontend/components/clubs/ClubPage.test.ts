import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import type { Cup } from "../../lib/competitions-api.ts";
import { registerComponentLoader } from "../../lib/component-test-loader.ts";
import type { ServerList } from "../../lib/server-list.ts";
import type { ClubSummary } from "./club-view.ts";

type TestGlobal = {
  testClub?: ClubSummary;
  testIsOutdated?: boolean;
  testLoadedData?: string[];
  testSelectedTab?: string;
  testSquadCups?: ServerList<Cup>;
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
    export const useSquadCups = () => ({ list: globalThis.testSquadCups, reload: () => {} });
    export const useClubCupSquad = (clubId, cupId) => {
      globalThis.testLoadedData.push(\`squad of \${cupId}\`);
      return {
        content: { data: { maxPlayers: 11, players: [{ id: "player-id", name: "Craque" }] }, status: "ready" },
        reload: () => {},
      };
    };
    export const useClubItems = () => {
      globalThis.testLoadedData.push("items");
      const lots = [{ expiresAt: null, expiryType: "end_of_next_season", quantity: 3 }];
      const expiredLots = [{ expiresAt: "2026-12-20T12:00:00.000Z", expiryType: "fixed_date", quantity: 2 }];
      return {
        content: {
          data: {
            expiredItems: [{ id: "item-id", lots: expiredLots, name: "VIP 7 dias", quantity: 2 }],
            items: [{ id: "item-id", lots, name: "VIP 7 dias", quantity: 3 }],
          },
          status: "ready",
        },
        isOutdated: Boolean(globalThis.testIsOutdated),
        refresh: async () => {},
        reload: () => {},
      };
    };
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

const COPA_BRAZUCA: Cup = { id: "cup-id", name: "Copa Brazuca", usesSquads: true };
const CUSTOM_CUP: Cup = { id: "custom-id", name: "Copa Verão", usesSquads: true };

function renderTab(
  selectedTab: string,
  viewerRole: string | null,
  squadCups: ServerList<Cup> = { items: [COPA_BRAZUCA], status: "ready" },
) {
  const isMember = viewerRole !== null;

  testGlobal.testClub = { ...CLUB, resources: isMember ? CLUB.resources : null };
  testGlobal.testLoadedData = [];
  testGlobal.testSelectedTab = selectedTab;
  testGlobal.testSquadCups = squadCups;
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
  assert.deepEqual(squadTab.loadedData, ["squad of cup-id"]);

  assert.match(resourcesTab.html, /1\.500/);
  assert.match(resourcesTab.html, /Só o presidente, o vice-presidente e os diretores podem ver os itens do clube\./);
  assert.deepEqual(resourcesTab.loadedData, []);
});

test("the tab of the squad is about the cups with squads of the season, whatever their names", () => {
  const customCupTab = renderTab("cup-squad", "player", { items: [CUSTOM_CUP], status: "ready" });

  assert.equal(customCupTab.tabLabels?.[2], "Copa Verão");
  assert.match(customCupTab.html, /Craque/);
  assert.doesNotMatch(customCupTab.html, /aria-label="Copa"/);
  assert.deepEqual(customCupTab.loadedData, ["squad of custom-id"]);

  const twoCupsTab = renderTab("cup-squad", "player", { items: [COPA_BRAZUCA, CUSTOM_CUP], status: "ready" });

  assert.equal(twoCupsTab.tabLabels?.[2], "Escalação");
  assert.match(twoCupsTab.html, /aria-label="Copa".*Copa Brazuca.*Copa Verão/);
  assert.deepEqual(twoCupsTab.loadedData, ["squad of cup-id"]);

  const noCupTab = renderTab("cup-squad", "player", { items: [], status: "ready" });

  assert.equal(noCupTab.tabLabels?.[2], "Escalação");
  assert.match(noCupTab.html, /A temporada atual ainda não tem uma copa com escalação\./);
  assert.deepEqual(noCupTab.loadedData, []);

  const loadingTab = renderTab("cup-squad", "player", { status: "loading" });

  assert.equal(loadingTab.tabLabels?.[2], "Escalação");
  assert.match(loadingTab.html, /Carregando/);
});

test("who leads the club sees its items with their expiry, and the expired ones apart", () => {
  for (const viewerRole of ["president", "vice_president", "director"]) {
    const { html, loadedData } = renderTab("resources", viewerRole);

    assert.match(html, /VIP 7 dias.*x3.*vence no fim da próxima temporada.*Vencidos.*VIP 7 dias.*x2.*venceu em 20\/12\/2026/);
    assert.deepEqual(loadedData, ["items"]);
  }
});

test("the items of the club stay on the screen, with a notice, when they could not be loaded again", () => {
  testGlobal.testIsOutdated = true;
  const { html } = renderTab("resources", "president");
  testGlobal.testIsOutdated = false;

  assert.match(html, /Não foi possível atualizar os itens\..*Tentar novamente.*VIP 7 dias.*x3/);
  assert.doesNotMatch(renderTab("resources", "president").html, /Não foi possível atualizar/);
});

test("every member can open the management, with its own role", () => {
  for (const viewerRole of ["president", "vice_president", "director", "captain", "player"]) {
    const { html, tabLabels } = renderTab("management", viewerRole);

    assert.deepEqual(tabLabels, MEMBER_TAB_LABELS);
    assert.match(html, new RegExp(`gestão: ${viewerRole}, 1500 moedas`));
  }
});
