import { FastifyInstance } from "fastify";
import { z } from "zod";
import { paymentOrderStatusEnum } from "@/db/schema";
import {
  paymentOrderParamsSchema,
  providerCodeSchema,
  replyWithPaymentError,
} from "@/routes/payments";
import {
  getPaymentOrdersPage,
  getPaymentReviewsPage,
  reconcilePaymentOrder,
  recordPaymentOrderRefund,
  resolvePaymentTransactionReview,
} from "@/services/paymentOrders";
import { paginationQuerySchema } from "@/utils/pagination";

const ordersQuerySchema = paginationQuerySchema
  .extend({
    playerId: z.uuid().optional(),
    status: z.enum(paymentOrderStatusEnum.enumValues).optional(),
  })
  .strict();
const confirmBodySchema = z.strictObject({ confirm: z.literal(true) });
const reconciliationBodySchema = z.strictObject({
  confirm: z.literal(true),
  transactionNsu: providerCodeSchema,
  invoiceSlug: providerCodeSchema,
});

export async function adminPaymentsRoutes(fastify: FastifyInstance) {
  fastify.get("/admin/payments/orders", async (request, reply) => {
    return reply
      .status(200)
      .send(await getPaymentOrdersPage(ordersQuerySchema.parse(request.query)));
  });

  fastify.get("/admin/payments/reviews", async (request, reply) => {
    const pagination = paginationQuerySchema.strict().parse(request.query);

    return reply.status(200).send(await getPaymentReviewsPage(pagination));
  });

  fastify.post("/admin/payments/orders/:paymentOrderId/reconcile", async (request, reply) => {
    const { paymentOrderId } = paymentOrderParamsSchema.parse(request.params);
    const { transactionNsu, invoiceSlug } = reconciliationBodySchema.parse(request.body);

    try {
      return reply.status(200).send(
        await reconcilePaymentOrder({
          adminUserId: request.authSession!.user.id,
          paymentOrderId,
          transactionNsu,
          invoiceSlug,
        })
      );
    } catch (error) {
      return replyWithPaymentError(error, reply);
    }
  });

  fastify.post("/admin/payments/orders/:paymentOrderId/refund", async (request, reply) => {
    const { paymentOrderId } = paymentOrderParamsSchema.parse(request.params);
    confirmBodySchema.parse(request.body);

    try {
      await recordPaymentOrderRefund({
        adminUserId: request.authSession!.user.id,
        paymentOrderId,
      });

      return reply.status(204).send();
    } catch (error) {
      return replyWithPaymentError(error, reply);
    }
  });

  fastify.post("/admin/payments/reviews/:paymentTransactionId/resolve", async (request, reply) => {
    const { paymentTransactionId } = z
      .object({ paymentTransactionId: z.uuid() })
      .parse(request.params);
    confirmBodySchema.parse(request.body);

    try {
      await resolvePaymentTransactionReview({
        adminUserId: request.authSession!.user.id,
        paymentTransactionId,
      });

      return reply.status(204).send();
    } catch (error) {
      return replyWithPaymentError(error, reply);
    }
  });
}
