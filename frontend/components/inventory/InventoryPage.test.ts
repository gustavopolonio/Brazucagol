import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { registerComponentLoader } from "../../lib/component-test-loader.ts";

// The page is the real one, without the requests.
registerComponentLoader({
  "@/components/inventory/useInventory": `
    const vip = { id: "vip", name: "VIP 7 dias", type: "vip", durationSeconds: 604800 };
    export const useActiveVip = () => ({
      failure: null,
      profile: { isVipActive: true, vipExpiresAt: new Date("2027-01-06T12:00:00.000Z") },
    });
    export const useInventory = () => ({
      consumeVip: () => {},
      content: {
        isOutdated: Boolean(globalThis.testIsOutdated),
        expiredItems: [
          { ...vip, lots: [{ expiresAt: "2026-12-20T12:00:00.000Z", expiryType: "fixed_date", quantity: 5 }], quantity: 5 },
        ],
        items: [
          {
            ...vip,
            lots: [
              { expiresAt: "2027-01-02T12:00:00.000Z", expiryType: "fixed_date", quantity: 1 },
              { expiresAt: null, expiryType: "end_of_next_season", quantity: 2 },
            ],
            quantity: 3,
          },
          {
            id: "pass",
            lots: [{ expiresAt: null, expiryType: "never", quantity: 1 }],
            name: "Passe",
            quantity: 1,
            type: "transfer_pass",
          },
        ],
        status: "ready",
      },
      feedback: null,
      itemIdInUse: null,
      refresh: () => {},
      reload: () => {},
    });
  `,
  "@/components/inventory/useItemsRefresh": `
    export const useItemsRefresh = () => new Date(globalThis.testCurrentDate ?? "2026-12-30T12:00:00.000Z");
  `,
  "next/navigation": "export const useRouter = () => ({ push: () => {} });",
});
const testGlobal = globalThis as unknown as { testCurrentDate?: string; testIsOutdated?: boolean };
const { InventoryPage } = await import("./InventoryPage.tsx");

test("shows the lots of each item, and the expired ones apart, without a button and out of the total", () => {
  const html = renderToStaticMarkup(createElement(InventoryPage));
  const [usableHtml, expiredHtml] = html.split("Itens vencidos");

  assert.match(usableHtml, /x1 vence em 3 dias \(02\/01\/2027\)/);
  assert.match(usableHtml, /x2 vence no fim da próxima temporada/);
  assert.match(usableHtml, />não expira</);
  assert.match(usableHtml, />x3</);
  assert.match(usableHtml, />21d</);
  assert.match(usableHtml, />Usar VIP</);
  assert.doesNotMatch(usableHtml, /venceu/);

  assert.match(expiredHtml, />x5</);
  assert.match(expiredHtml, />venceu em 20\/12\/2026</);
  assert.doesNotMatch(expiredHtml, /<button/);
});

test("shows the active VIP and its limit", () => {
  const html = renderToStaticMarkup(createElement(InventoryPage));

  assert.match(html, /VIP até 06\/01\/2027, 09:00 \(Brasília\)/);
  assert.match(html, /Tempo ativo: 7 dias\. Ainda dá para ativar 14 dias, até o limite de 21 dias\./);
});

test("keeps the items on the screen, with a notice, when they could not be loaded again", () => {
  assert.doesNotMatch(renderToStaticMarkup(createElement(InventoryPage)), /Não foi possível atualizar/);

  testGlobal.testIsOutdated = true;
  const html = renderToStaticMarkup(createElement(InventoryPage));
  testGlobal.testIsOutdated = false;

  assert.match(html, /Não foi possível atualizar os itens\..*Tentar novamente.*VIP 7 dias.*x3.*Usar VIP/);
});

test("a device with the clock ahead does not say that a usable VIP expired", () => {
  testGlobal.testCurrentDate = "2027-01-05T12:00:00.000Z";
  const [usableHtml, expiredHtml] = renderToStaticMarkup(createElement(InventoryPage)).split("Itens vencidos");
  testGlobal.testCurrentDate = undefined;

  assert.match(usableHtml, /x1 vencimento: 02\/01\/2027 às 09:00 \(Brasília\) \(confirmando\.\.\.\)/);
  assert.doesNotMatch(usableHtml, /venceu|vence hoje|vence em/);
  assert.match(expiredHtml, /venceu em 20\/12\/2026/);
});
