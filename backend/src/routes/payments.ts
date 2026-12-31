import { FastifyInstance, type FastifyReply, type FastifyRequest } from "fastify";
import { z } from "zod";
import {
  MAX_ORDER_ITEM_QUANTITY,
  MAX_ORDER_ITEMS,
  PAYMENT_WEBHOOK_MAX_BODY_BYTES,
  type PAYMENT_RATE_LIMITS,
} from "@/config/payments";
import { getClientIpAddress } from "@/lib/clientIpAddress";
import { describeErrorForLog } from "@/lib/errorLogging";
import { PaymentError } from "@/services/paymentError";
import {
  cancelLoggedPlayerPaymentOrder,
  confirmLoggedPlayerPayment,
  getLoggedPlayerPaymentOrder,
} from "@/services/paymentOrders";
import { consumePaymentRateLimit } from "@/services/paymentRateLimit";
import { confirmInfinitePayWebhookPayment } from "@/services/paymentWebhook";
import { createLoggedPlayerRealMoneyPurchase } from "@/services/playerRealMoneyPurchase";

/** A code of the provider, whose format is not documented. */
export const providerCodeSchema = z.string().regex(/^[\x21-\x7e]{1,255}$/);
export const paymentOrderParamsSchema = z.object({ paymentOrderId: z.uuid() });

export function replyWithPaymentError(error: unknown, reply: FastifyReply): FastifyReply {
  if (error instanceof PaymentError) {
    return reply.status(error.statusCode).send({ error: error.code, message: error.message });
  }

  throw error;
}

function limitRequests(
  limitName: keyof typeof PAYMENT_RATE_LIMITS,
  getSubject: (request: FastifyRequest) => string
) {
  return async function refuseAboveLimit(request: FastifyRequest, reply: FastifyReply) {
    const { retryAfterMs } = await consumePaymentRateLimit({
      limitName,
      subject: getSubject(request),
    });

    if (retryAfterMs > 0) {
      return reply
        .status(429)
        .header("retry-after", Math.ceil(retryAfterMs / 1000))
        .send({ error: "too_many_requests", message: "Too many requests." });
    }
  };
}

const getUserId = (request: FastifyRequest) => request.authSession!.user.id;

// Only what is used. The rest of the body, as the items, is never read.
const webhookBodySchema = z.object({
  invoice_slug: providerCodeSchema,
  amount: z.int().positive(),
  transaction_nsu: providerCodeSchema,
  order_nsu: providerCodeSchema,
  // It is only shown, so a strange one must not refuse the payment
  receipt_url: z
    .url({ protocol: /^https$/ })
    .max(2048)
    .optional()
    .catch(undefined),
});
const webhookQuerySchema = z.object({ token: z.string().max(100).default("") });

// Public: the provider has no session. See "Payments" in README.md for what protects it.
export const paymentsRoutes = async (fastify: FastifyInstance) => {
  fastify.register(webhookRoute, {
    logSerializers: {
      // The query has the token of the order
      req: ({ method, url, ip }: FastifyRequest) => `${method} ${url.split("?")[0]} from ${ip}`,
    },
  });
};

async function webhookRoute(fastify: FastifyInstance) {
  fastify.post(
    "/payments/infinitepay/webhook",
    {
      bodyLimit: PAYMENT_WEBHOOK_MAX_BODY_BYTES,
      onRequest: limitRequests("payment_webhook", getClientIpAddress),
    },
    async (request, reply) => {
      const { token } = webhookQuerySchema.parse(request.query);
      const payload = webhookBodySchema.parse(request.body);

      try {
        return reply.status(200).send(await confirmInfinitePayWebhookPayment({ token, payload }));
      } catch (error) {
        if (error instanceof PaymentError) {
          request.log.warn(
            {
              code: error.code,
              reason: describeErrorForLog(error),
              orderNsu: payload.order_nsu,
              transactionNsu: payload.transaction_nsu,
            },
            "Payment webhook refused"
          );
        }

        return replyWithPaymentError(error, reply);
      }
    }
  );
}

const purchaseBodySchema = z.object({
  items: z
    .array(
      z.object({
        storeItemId: z.uuid(),
        quantity: z.number().int().positive().max(MAX_ORDER_ITEM_QUANTITY),
      })
    )
    .min(1)
    .max(MAX_ORDER_ITEMS),
});
const confirmationBodySchema = z.strictObject({
  transactionNsu: providerCodeSchema,
  invoiceSlug: providerCodeSchema,
});

export const protectedPaymentsRoutes = async (fastify: FastifyInstance) => {
  fastify.post(
    "/players/items/purchase/real-money",
    { preHandler: limitRequests("payment_order_creation", getUserId) },
    async (request, reply) => {
      const { items } = purchaseBodySchema.parse(request.body);
      const { user } = request.authSession!;

      try {
        const checkout = await createLoggedPlayerRealMoneyPurchase({
          userId: user.id,
          userName: user.name,
          userEmail: user.email,
          items,
        });

        return reply.status(201).send(checkout);
      } catch (error) {
        return replyWithPaymentError(error, reply);
      }
    }
  );

  fastify.get("/payments/orders/:paymentOrderId", async (request, reply) => {
    const { paymentOrderId } = paymentOrderParamsSchema.parse(request.params);

    try {
      return reply
        .status(200)
        .send(await getLoggedPlayerPaymentOrder({ userId: getUserId(request), paymentOrderId }));
    } catch (error) {
      return replyWithPaymentError(error, reply);
    }
  });

  fastify.post(
    "/payments/orders/:paymentOrderId/confirm",
    { preHandler: limitRequests("payment_order_confirmation", getUserId) },
    async (request, reply) => {
      const { paymentOrderId } = paymentOrderParamsSchema.parse(request.params);
      const payment = confirmationBodySchema.parse(request.body);

      try {
        return reply.status(200).send(
          await confirmLoggedPlayerPayment({
            userId: getUserId(request),
            paymentOrderId,
            ...payment,
          })
        );
      } catch (error) {
        return replyWithPaymentError(error, reply);
      }
    }
  );

  fastify.post("/payments/orders/:paymentOrderId/cancel", async (request, reply) => {
    const { paymentOrderId } = paymentOrderParamsSchema.parse(request.params);

    try {
      await cancelLoggedPlayerPaymentOrder({ userId: getUserId(request), paymentOrderId });

      return reply.status(204).send();
    } catch (error) {
      return replyWithPaymentError(error, reply);
    }
  });
};
