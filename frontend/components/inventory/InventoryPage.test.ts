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
  "@/components/inventory/useItemExpiry": `
    export const useItemExpiry = () => new Date("2026-12-30T12:00:00.000Z");
  `,
  "next/navigation": "export const useRouter = () => ({ push: () => {} });",
});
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
