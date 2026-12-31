import { FastifyInstance } from "fastify";
import { z } from "zod";
import { shareClaimStatusEnum } from "@/db/schema";
import { singleLineTextSchema } from "@/routes/adminNews";
import { replyWithShareClaimError } from "@/routes/playerShareClaims";
import {
  approveShareClaim,
  getShareClaimsPage,
  rejectShareClaim,
} from "@/services/playerShareClaims";
import { paginationQuerySchema } from "@/utils/pagination";

const claimsQuerySchema = paginationQuerySchema
  .extend({ status: z.enum(shareClaimStatusEnum.enumValues).optional() })
  .strict();
const claimParamsSchema = z.object({ shareClaimId: z.uuid() });
const rejectionBodySchema = z.strictObject({ reason: singleLineTextSchema.max(300) });

export async function adminShareClaimsRoutes(fastify: FastifyInstance) {
  fastify.get("/admin/share-claims", async (request, reply) => {
    return reply.status(200).send(await getShareClaimsPage(claimsQuerySchema.parse(request.query)));
  });

  fastify.post("/admin/share-claims/:shareClaimId/approve", async (request, reply) => {
    const { shareClaimId } = claimParamsSchema.parse(request.params);

    try {
      return reply
        .status(200)
        .send(await approveShareClaim({ adminUserId: request.authSession!.user.id, shareClaimId }));
    } catch (error) {
      return replyWithShareClaimError(error, reply);
    }
  });

  fastify.post("/admin/share-claims/:shareClaimId/reject", async (request, reply) => {
    const { shareClaimId } = claimParamsSchema.parse(request.params);
    const { reason } = rejectionBodySchema.parse(request.body);

    try {
      await rejectShareClaim({
        adminUserId: request.authSession!.user.id,
        shareClaimId,
        reason,
      });

      return reply.status(204).send();
    } catch (error) {
      return replyWithShareClaimError(error, reply);
    }
  });
}
