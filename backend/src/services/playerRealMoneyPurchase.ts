import crypto from "node:crypto";
import {
  CHECKOUT_REQUEST_STALE_MS,
  MAX_ORDER_ITEM_QUANTITY,
  MIN_ORDER_AMOUNT_CENTS,
  PAYMENT_ORDER_LIFETIME_MS,
} from "@/config/payments";
import { env } from "@/env";
import { db } from "@/lib/drizzle";
import { describeErrorForLog } from "@/lib/errorLogging";
import {
  createPaymentOrderItem,
  listPaymentOrderItemsByPaymentOrderId,
} from "@/repositories/paymentOrderItemsRepository";
import {
  claimStaleCheckoutRequest,
  closePaymentOrder,
  createPaymentOrder,
  expirePaymentOrders,
  getOpenPaymentOrderByCartKey,
  markPaymentOrderCheckoutCreated,
  type PaymentOrderRow,
} from "@/repositories/paymentOrdersRepository";
import { getPlayerIdByUserId } from "@/repositories/playerRepository";
import { listStoreItemsByIds } from "@/repositories/storeItemsRepository";
import { createInfinitePayCheckoutLink } from "@/services/infinitePay";
import { PaymentError } from "@/services/paymentError";

// The open order found by a request can be paid or expire before it is read. It is not expected twice.
const MAX_CREATION_ATTEMPTS = 3;

export interface RealMoneyPurchaseItemInput {
  storeItemId: string;
  quantity: number;
}

export interface CreateLoggedPlayerRealMoneyPurchaseParams {
  userId: string;
  userName: string;
  userEmail: string;
  items: RealMoneyPurchaseItemInput[];
}

export interface CreateLoggedPlayerRealMoneyPurchaseResult {
  paymentOrderId: string;
  orderNsu: string;
  checkoutUrl: string;
}

interface PricedItem {
  storeItemId: string;
  quantity: number;
  unitPriceCents: number;
  amountCents: number;
}

function sumQuantities(items: RealMoneyPurchaseItemInput[]): Map<string, number> {
  const quantityByItemId = new Map<string, number>();

  for (const { storeItemId, quantity } of items) {
    quantityByItemId.set(storeItemId, (quantityByItemId.get(storeItemId) ?? 0) + quantity);
  }

  const hasOnlyValidQuantities = [...quantityByItemId.values()].every(
    (quantity) => Number.isInteger(quantity) && quantity > 0 && quantity <= MAX_ORDER_ITEM_QUANTITY
  );

  if (quantityByItemId.size === 0 || !hasOnlyValidQuantities) {
    throw new PaymentError(
      "invalid_cart",
      `An order needs at least one item, and from 1 to ${MAX_ORDER_ITEM_QUANTITY} of each.`
    );
  }

  return quantityByItemId;
}

// The prices come only from the store. They are saved in the order, so later changes do not affect it.
async function priceItems(items: RealMoneyPurchaseItemInput[]): Promise<PricedItem[]> {
  const quantityByItemId = sumQuantities(items);
  const storeItems = await listStoreItemsByIds({ db, storeItemIds: [...quantityByItemId.keys()] });

  if (storeItems.length !== quantityByItemId.size) {
    throw new PaymentError("store_item_not_found", "One or more store items were not found.");
  }

  const pricedItems = storeItems.map(
    ({ id, isAvailableInStore, pricingType, realMoneyPriceCents }) => {
      if (
        !isAvailableInStore ||
        pricingType === "coins_only" ||
        realMoneyPriceCents === null ||
        realMoneyPriceCents <= 0
      ) {
        throw new PaymentError(
          "store_item_not_for_sale",
          "One or more store items are not for sale with real money."
        );
      }

      const quantity = quantityByItemId.get(id)!;

      return {
        storeItemId: id,
        quantity,
        unitPriceCents: realMoneyPriceCents,
        amountCents: realMoneyPriceCents * quantity,
      };
    }
  );

  return pricedItems.sort((firstItem, secondItem) =>
    firstItem.storeItemId < secondItem.storeItemId ? -1 : 1
  );
}

// With the prices, so an order from before a price change is not used again
function createCartKey(pricedItems: PricedItem[]): string {
  const cart = pricedItems.map(({ storeItemId, quantity, unitPriceCents }) =>
    [storeItemId, quantity, unitPriceCents].join(":")
  );

  return crypto.createHash("sha256").update(cart.join("|")).digest("hex");
}

interface CreateOrderProps {
  playerId: string;
  buyerEmail: string;
  cartKey: string;
  pricedItems: PricedItem[];
}

/** Returns null when the player already has an open order with this cart. */
async function createOrder({
  playerId,
  buyerEmail,
  cartKey,
  pricedItems,
}: CreateOrderProps): Promise<PaymentOrderRow | null> {
  const paymentOrderId = crypto.randomUUID();
  const amountCents = pricedItems.reduce((total, pricedItem) => total + pricedItem.amountCents, 0);

  if (amountCents < MIN_ORDER_AMOUNT_CENTS) {
    throw new PaymentError("amount_below_minimum", "The order is below the minimum payment.");
  }

  return db.transaction(async (transaction) => {
    const paymentOrder = await createPaymentOrder({
      db: transaction,
      id: paymentOrderId,
      playerId,
      buyerEmail,
      amountCents,
      orderNsu: paymentOrderId,
      cartKey,
      redirectUrl: env.INFINITEPAY_CHECKOUT_REDIRECT_URL,
      webhookUrl: env.INFINITEPAY_CHECKOUT_WEBHOOK_URL, // Without the token
      createdAt: new Date(),
    });

    if (paymentOrder) {
      for (const pricedItem of pricedItems) {
        await createPaymentOrderItem({ db: transaction, paymentOrderId, ...pricedItem });
      }
    }

    return paymentOrder;
  });
}

/**
 * Creates the order, or finds the one that is already open with the same cart. A repeated request, as in a double
 * click or after a lost answer, never creates another order: the database accepts only one open for each cart.
 */
async function findOrCreateOrder(order: CreateOrderProps): Promise<PaymentOrderRow> {
  for (let attempt = 1; attempt <= MAX_CREATION_ATTEMPTS; attempt += 1) {
    const createdPaymentOrder = await createOrder(order);

    if (createdPaymentOrder) {
      return createdPaymentOrder;
    }

    const openPaymentOrder = await getOpenPaymentOrderByCartKey({ db, ...order });

    if (openPaymentOrder?.status === "checkout_created") {
      return openPaymentOrder;
    }

    if (openPaymentOrder) {
      const currentDate = new Date();
      const isClaimed = await claimStaleCheckoutRequest({
        db,
        paymentOrderId: openPaymentOrder.id,
        requestedBefore: new Date(currentDate.getTime() - CHECKOUT_REQUEST_STALE_MS),
        requestedAt: currentDate,
      });

      if (isClaimed) {
        return openPaymentOrder;
      }

      break;
    }
  }

  throw new PaymentError("checkout_in_progress", "This purchase is already being created.");
}

async function requestCheckout(
  paymentOrder: PaymentOrderRow,
  { userName, userEmail }: Pick<CreateLoggedPlayerRealMoneyPurchaseParams, "userName" | "userEmail">
): Promise<string> {
  try {
    const paymentOrderItems = await listPaymentOrderItemsByPaymentOrderId({
      db,
      paymentOrderId: paymentOrder.id,
    });
    const { url: checkoutUrl } = await createInfinitePayCheckoutLink({
      orderNsu: paymentOrder.orderNsu,
      customerName: userName,
      customerEmail: userEmail,
      items: paymentOrderItems.map(({ quantity, unitPriceCents, name }) => ({
        quantity,
        price: unitPriceCents,
        description: name,
      })),
      validUntil: new Date(paymentOrder.createdAt.getTime() + PAYMENT_ORDER_LIFETIME_MS),
    });

    if (
      !(await markPaymentOrderCheckoutCreated({ db, paymentOrderId: paymentOrder.id, checkoutUrl }))
    ) {
      throw new PaymentError("payment_order_not_open", "The purchase is not open anymore.");
    }

    return checkoutUrl;
  } catch (error) {
    console.error(
      `[payment] checkout failed paymentOrderId=${paymentOrder.id}: ${describeErrorForLog(error)}`
    );
    // Changes nothing if the order is not waiting for its checkout anymore
    await closePaymentOrder({ db, paymentOrderId: paymentOrder.id, status: "failed" });

    if (error instanceof PaymentError && error.code === "payment_provider_unavailable") {
      throw new PaymentError("checkout_unavailable", "The checkout could not be created.");
    }

    throw error;
  }
}

export async function createLoggedPlayerRealMoneyPurchase({
  userId,
  userName,
  userEmail,
  items,
}: CreateLoggedPlayerRealMoneyPurchaseParams): Promise<CreateLoggedPlayerRealMoneyPurchaseResult> {
  const player = await getPlayerIdByUserId({ db, userId });

  if (!player) {
    throw new PaymentError("player_not_found", "Player not found.");
  }

  const pricedItems = await priceItems(items);

  // The worker does it too, but a link that is about to close must not be given again
  await expirePaymentOrders({
    db,
    playerId: player.id,
    createdBefore: new Date(Date.now() - PAYMENT_ORDER_LIFETIME_MS),
  });

  const paymentOrder = await findOrCreateOrder({
    playerId: player.id,
    buyerEmail: userEmail,
    cartKey: createCartKey(pricedItems),
    pricedItems,
  });

  return {
    paymentOrderId: paymentOrder.id,
    orderNsu: paymentOrder.orderNsu,
    checkoutUrl:
      paymentOrder.checkoutUrl ?? (await requestCheckout(paymentOrder, { userName, userEmail })),
  };
}
