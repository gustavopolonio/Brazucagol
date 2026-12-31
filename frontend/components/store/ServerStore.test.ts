import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { registerComponentLoader } from "../../lib/component-test-loader.ts";
import type { StoreCatalogItem } from "../../lib/store-api.ts";
import type { StoreData } from "./useServerStore.ts";

type TestGlobal = {
  testBuyingItemId?: string | null;
  testIsOutdated?: boolean;
  testStore?: StoreData;
};

const testGlobal = globalThis as unknown as TestGlobal;

// The screen is the real one, without the requests. Every tab is open.
registerComponentLoader({
  "@/components/store/useServerStore": `
    export const useServerStore = () => ({
      buyingItemId: globalThis.testBuyingItemId,
      buyItem: () => {},
      content: {
        data: { data: globalThis.testStore, isOutdated: globalThis.testIsOutdated },
        status: "ready",
      },
      feedback: null,
      refresh: () => {},
      reload: () => {},
    });
  `,
  "@/components/ui/Tabs": "export const Tabs = ({ tabs }) => tabs.map(({ content }) => content);",
});
const { ServerStore } = await import("./ServerStore.tsx");

const TRANSFER_PASS: StoreCatalogItem = {
  coinPrice: 35_000,
  durationSeconds: null,
  id: "pass-id",
  name: "Passe",
  realMoneyPriceCents: 499,
  type: "transfer_pass",
};
const VIP: StoreCatalogItem = {
  ...TRANSFER_PASS,
  coinPrice: null,
  durationSeconds: 86_400,
  id: "vip-id",
  name: "VIP",
  realMoneyPriceCents: 1_299,
  type: "vip",
};

function renderStore(
  store: Partial<StoreData>,
  { buyingItemId = null, isOutdated = false }: { buyingItemId?: string | null; isOutdated?: boolean } = {},
): string {
  testGlobal.testBuyingItemId = buyingItemId;
  testGlobal.testIsOutdated = isOutdated;
  testGlobal.testStore = { coins: 42_800, items: [VIP, TRANSFER_PASS], purchases: [], ...store };

  return renderToStaticMarkup(createElement(ServerStore));
}

function getButton(html: string, label: string): string | undefined {
  return html.match(/<button[^>]*>/g)?.find((button) => button.includes(`aria-label="${label}"`));
}

function isDisabled(button: string | undefined): boolean {
  assert.ok(button);
  return / disabled=""/.test(button);
}

test("sells for coins only what has a price in coins, and nothing in real money yet", () => {
  const html = renderStore({});

  assert.match(html, /35\.000 moedas/);
  assert.match(html, /R\$\s12,99/);
  assert.equal(isDisabled(getButton(html, "Comprar Passe com moedas")), false);
  assert.equal(getButton(html, "Comprar VIP com moedas"), undefined);
  assert.equal(isDisabled(getButton(html, "Comprar VIP em reais: em breve")), true);
  assert.equal(isDisabled(getButton(html, "Comprar Passe em reais: em breve")), true);
});

test("blocks a purchase without enough coins, and another one while the first is not finished", () => {
  const poorHtml = renderStore({ coins: 1_000 });
  assert.equal(isDisabled(getButton(poorHtml, "Comprar Passe com moedas")), true);
  assert.match(poorHtml, /Moedas insuficientes: faltam 34\.000 moedas/);

  const buyingHtml = renderStore({}, { buyingItemId: "pass-id" });
  assert.equal(isDisabled(getButton(buyingHtml, "Comprar Passe com moedas")), true);
  assert.match(buyingHtml, /Comprando\.\.\./);
});

test("tells an empty store and an empty history from what could not be loaded", () => {
  const emptyHtml = renderStore({ items: [] });
  assert.match(emptyHtml, /não tem nenhum item à venda/);
  assert.match(emptyHtml, /ainda não comprou nada/);
  assert.doesNotMatch(emptyHtml, /Tentar novamente/);

  const failedHtml = renderStore({ purchases: null });
  assert.match(failedHtml, /Não foi possível carregar as suas compras/);
  assert.match(failedHtml, /Tentar novamente/);
  assert.equal(isDisabled(getButton(failedHtml, "Comprar Passe com moedas")), false);

  assert.match(renderStore({}, { isOutdated: true }), /Não foi possível atualizar a loja/);
});
