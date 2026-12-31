import Link from "next/link";

import { realMoneyFormatter } from "@/components/store/store-utils";
import { Button } from "@/components/ui/Button";
import { InfoBox } from "@/components/ui/InfoBox";
import { getPaymentOrderText } from "@/lib/payment-messages";
import type { PaymentOrderState } from "@/lib/payment-order";

const actionClassName = "rounded-full px-5 py-2 text-sm font-black";

/** Where the last purchase with real money is, and what the player can do about it. */
export function PaymentOrderNotice({
  hasReturned,
  isDisabled,
  onCancel,
  onCheck,
  onClose,
  state,
}: Readonly<{
  hasReturned: boolean;
  isDisabled: boolean;
  onCancel: (paymentOrderId: string) => void;
  onCheck: () => void;
  onClose: () => void;
  state: Exclude<PaymentOrderState, { status: "notFound" }>;
}>) {
  if (state.status === "loading") {
    return (
      <div role="status">
        <InfoBox>Carregando a sua compra...</InfoBox>
      </div>
    );
  }

  if (state.status === "failed") {
    return (
      <div className="space-y-3" role="alert">
        <InfoBox>Não foi possível conferir a sua compra. Se você já pagou, não pague de novo.</InfoBox>
        <Button className={actionClassName} onClick={onCheck} variant="secondary">
          Tentar novamente
        </Button>
      </div>
    );
  }

  const { isChecking, order } = state;
  const { text, title } = getPaymentOrderText(order, { hasReturned, isChecking });

  return (
    <section
      aria-label="Compra em reais"
      className="space-y-3 rounded-[18px] border border-[var(--homepage-highlight-border)] bg-[linear-gradient(180deg,var(--homepage-highlight-start)_0%,var(--homepage-highlight-end)_100%)] p-4"
    >
      <div role="status">
        <p className="font-black text-[var(--homepage-panel-text-strong)]">{title}</p>
        <p className="mt-1 text-sm font-bold text-[var(--homepage-panel-text)]">
          {order.items.map(({ name, quantity }) => `${name} x${quantity}`).join(", ")}
          {" - "}
          {realMoneyFormatter.format(order.amountCents / 100)}
        </p>
        <p className="mt-1 text-sm font-semibold text-[var(--homepage-panel-text)]">{text}</p>
      </div>

      {isChecking ? null : (
        <div className="flex flex-wrap gap-2">
          {order.status === "pending" ? (
            <>
              {order.checkoutUrl && !hasReturned && !order.isPaymentInReview ? (
                <a
                  className={`${actionClassName} inline-flex items-center bg-[var(--homepage-highlight-label)] text-white`}
                  href={order.checkoutUrl}
                >
                  Continuar pagamento
                </a>
              ) : null}
              <Button className={actionClassName} disabled={isDisabled} onClick={onCheck} variant="secondary">
                Conferir agora
              </Button>
              {hasReturned ? null : (
                <Button
                  className={actionClassName}
                  disabled={isDisabled}
                  onClick={() => onCancel(order.id)}
                  variant="secondary"
                >
                  Cancelar compra
                </Button>
              )}
            </>
          ) : (
            <>
              {order.status === "paid" ? (
                <Link
                  className={`${actionClassName} inline-flex items-center bg-[var(--homepage-highlight-label)] text-white`}
                  href="/inventario"
                >
                  Ver inventário
                </Link>
              ) : null}
              <Button className={actionClassName} onClick={onClose} variant="secondary">
                Fechar
              </Button>
            </>
          )}
        </div>
      )}
    </section>
  );
}
