"use client";

import { useEffect, useEffectEvent, useState } from "react";

import { usePlayerSession } from "@/components/session/PlayerSessionProvider";
import { getCancelErrorFeedback, getCheckoutErrorFeedback } from "@/lib/payment-messages";
import {
  findWatchedPayment,
  rememberPayment,
  removePaymentReturn,
  watchPaymentOrder,
  type PaymentOrderState,
  type WatchedPayment,
} from "@/lib/payment-order";
import { paymentsApi } from "@/lib/payments-api";
import { getPlayerProfileClient } from "@/lib/player-profile";
import type { StoreCatalogItem } from "@/lib/store-api";
import type { ActionFeedback } from "@/lib/transfer-messages";

const getStorage = () => window.localStorage;

/** The last purchase with real money of the player. `onPaid` runs when the server says that it was paid. */
export function usePaymentOrder(onPaid: () => void) {
  const { reloadSession } = usePlayerSession();
  // The store is only on the screen after the session is loaded, so never on the server.
  const [watchedPayment, setWatchedPayment] = useState<WatchedPayment | null>(() =>
    findWatchedPayment(window.location.href, getStorage),
  );
  const [state, setState] = useState<PaymentOrderState>({ status: "loading" });

  function watch(nextPayment: WatchedPayment | null) {
    rememberPayment(nextPayment, getStorage);
    setState({ status: "loading" });
    setWatchedPayment(nextPayment);
  }

  const handleChange = useEffectEvent((nextState: PaymentOrderState) => {
    setState(nextState);

    if (nextState.status === "failed" && nextState.isSessionRefused) {
      reloadSession();
    }

    if (nextState.status === "notFound" || (nextState.status === "ready" && nextState.order.status !== "pending")) {
      rememberPayment(null, getStorage);
    }

    if (nextState.status === "ready" && nextState.order.status === "paid") {
      getPlayerProfileClient()?.refresh();
      onPaid();
    }
  });

  useEffect(() => {
    if (!watchedPayment) {
      return;
    }

    const abortController = new AbortController();
    // A reload of the page must find the purchase after its codes leave the address.
    rememberPayment(watchedPayment, getStorage);
    window.history.replaceState(null, "", removePaymentReturn(window.location.href));
    void watchPaymentOrder({
      api: paymentsApi,
      onChange: (nextState) => handleChange(nextState),
      signal: abortController.signal,
      watchedPayment,
    });

    return () => abortController.abort();
  }, [watchedPayment]);

  return {
    /** Creates the order and leaves the app to the page of the provider. */
    async buy({ id }: StoreCatalogItem, quantity: number): Promise<ActionFeedback> {
      try {
        const { checkoutUrl, paymentOrderId } = await paymentsApi.createOrder(id, quantity);
        watch({ paymentOrderId, paymentReturn: null });
        window.location.assign(checkoutUrl);

        return { text: "Abrindo a página de pagamento...", tone: "success" };
      } catch (error) {
        return getCheckoutErrorFeedback(error);
      }
    },

    async cancel(paymentOrderId: string): Promise<ActionFeedback> {
      try {
        await paymentsApi.cancelOrder(paymentOrderId);
        watch(null);

        return { text: "Compra cancelada.", tone: "success" };
      } catch (error) {
        watch({ paymentOrderId, paymentReturn: null });

        return getCancelErrorFeedback(error);
      }
    },

    check: () => {
      if (watchedPayment) {
        watch({ ...watchedPayment });
      }
    },
    close: () => watch(null),
    hasReturned: watchedPayment?.paymentReturn != null,
    /** `null` when there is no purchase to show. */
    state: watchedPayment && state.status !== "notFound" ? state : null,
  };
}
