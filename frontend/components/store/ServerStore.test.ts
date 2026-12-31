import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { registerComponentLoader } from "../../lib/component-test-loader.ts";
import type { PaymentOrderState } from "../../lib/payment-order.ts";
import type { PaymentOrder } from "../../lib/payments-api.ts";
import type { StoreCatalogItem } from "../../lib/store-api.ts";
import type { StoreData } from "./useServerStore.ts";

type TestGlobal = {
  testBuyingItemId?: string | null;
  testIsOutdated?: boolean;
  testPaymentOrder?: { hasReturned: boolean; state: PaymentOrderState | null };
  testStore?: StoreData;
};

const testGlobal = globalThis as unknown as TestGlobal;

// The screen is the real one, without the requests. Every tab is open.
registerComponentLoader({
  "@/components/store/useServerStore": `
    export const useServerStore = () => ({
      buyingItemId: globalThis.testBuyingItemId,
      buyItem: () => {},
      buyItemWithRealMoney: () => {},
      content: {
        data: { data: globalThis.testStore, isOutdated: globalThis.testIsOutdated },
        status: "ready",
      },
      feedback: null,
      paymentOrder: {
        ...globalThis.testPaymentOrder,
        onCancel: () => {},
        onCheck: () => {},
        onClose: () => {},
      },
      refresh: () => {},
      reload: () => {},
    });
  `,
  "next/link": "export default ({ children, href }) => `${children} (${href})`;",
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
  {
    buyingItemId = null,
    isOutdated = false,
    paymentOrder = { hasReturned: false, state: null },
  }: { buyingItemId?: string | null; isOutdated?: boolean; paymentOrder?: TestGlobal["testPaymentOrder"] } = {},
): string {
  testGlobal.testPaymentOrder = paymentOrder;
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

test("sells each item only by the prices that it has", () => {
  const html = renderStore({});

  assert.match(html, /35\.000 moedas/);
  assert.match(html, /R\$\s12,99/);
  assert.equal(isDisabled(getButton(html, "Comprar Passe com moedas")), false);
  assert.equal(getButton(html, "Comprar VIP com moedas"), undefined);
  assert.equal(isDisabled(getButton(html, "Comprar VIP em reais")), false);
  assert.equal(isDisabled(getButton(html, "Comprar Passe em reais")), false);

  const coinsOnlyHtml = renderStore({ items: [{ ...TRANSFER_PASS, realMoneyPriceCents: null }] });
  assert.equal(getButton(coinsOnlyHtml, "Comprar Passe em reais"), undefined);
});

test("blocks a purchase without enough coins, and another one while the first is not finished", () => {
  const poorHtml = renderStore({ coins: 1_000 });
  assert.equal(isDisabled(getButton(poorHtml, "Comprar Passe com moedas")), true);
  assert.match(poorHtml, /Moedas insuficientes: faltam 34\.000 moedas/);

  const buyingHtml = renderStore({}, { buyingItemId: "pass-id" });
  assert.equal(isDisabled(getButton(buyingHtml, "Comprar Passe com moedas")), true);
  assert.equal(isDisabled(getButton(buyingHtml, "Comprar VIP em reais")), true);
  assert.match(buyingHtml, /Comprando\.\.\./);
});

test("shows where the purchase with real money is, and only what can be done with it", () => {
  const order: PaymentOrder = {
    amountCents: 998,
    checkoutUrl: "https://checkout.test/1",
    id: "order-id",
    isPaymentInReview: false,
    items: [{ name: "Passe", quantity: 2 }],
    status: "pending",
  };
  const renderOrder = (changes: Partial<PaymentOrder>, { hasReturned = false, isChecking = false } = {}) =>
    renderStore({}, {
      paymentOrder: { hasReturned, state: { isChecking, order: { ...order, ...changes }, status: "ready" } },
    });

  assert.doesNotMatch(renderStore({}), /Compra em reais/);

  const pendingHtml = renderOrder({});
  assert.match(pendingHtml, /Compra aguardando o pagamento/);
  assert.match(pendingHtml, /Passe x2 - R\$\s9,98/);
  assert.match(pendingHtml, /href="https:\/\/checkout\.test\/1"/);
  assert.match(pendingHtml, /Cancelar compra/);

  // The player may already have paid: nothing invites to pay again
  const checkingHtml = renderOrder({}, { hasReturned: true, isChecking: true });
  assert.match(checkingHtml, /Confirmando o seu pagamento/);
  const unconfirmedHtml = renderOrder({}, { hasReturned: true });
  assert.match(unconfirmedHtml, /não pague de novo/);
  for (const html of [checkingHtml, unconfirmedHtml]) {
    assert.doesNotMatch(html, /Continuar pagamento|Cancelar compra/);
  }

  const paidHtml = renderOrder({ checkoutUrl: null, status: "paid" });
  assert.match(paidHtml, /Pagamento confirmado!/);
  assert.match(paidHtml, /Ver inventário \(\/inventario\)/);
  for (const [status, text] of [
    ["failed", /Nada foi cobrado/],
    ["cancelled", /Compra cancelada/],
    ["expired", /Compra expirada/],
    ["refunded", /Compra reembolsada/],
  ] as const) {
    assert.match(renderOrder({ checkoutUrl: null, status }), text);
  }

  // Paid after it was closed: the player must not be told to buy again.
  for (const status of ["pending", "failed", "cancelled", "expired"] as const) {
    const reviewHtml = renderOrder({ isPaymentInReview: true, status });
    assert.match(reviewHtml, /Pagamento em análise/);
    assert.match(reviewHtml, /Não pague de novo/);
    assert.doesNotMatch(reviewHtml, /Continuar pagamento|Faça a compra de novo|Nada foi cobrado/);
  }
  assert.match(renderOrder({ isPaymentInReview: true, status: "paid" }), /Pagamento confirmado!/);

  const failedHtml = renderStore({}, {
    paymentOrder: { hasReturned: true, state: { isSessionRefused: false, status: "failed" } },
  });
  assert.match(failedHtml, /Não foi possível conferir a sua compra/);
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
