import { FastifyInstance, type FastifyReply } from "fastify";
import { z } from "zod";
import {
  createLoggedPlayerShareClaim,
  getLoggedPlayerShareClaim,
} from "@/services/playerShareClaims";
import { ShareClaimError } from "@/services/shareClaimError";

const instagramHandleSchema = z
  .string()
  .trim()
  .transform((handle) => handle.replace(/^@/, ""))
  .pipe(z.string().regex(/^[A-Za-z0-9._]{1,30}$/));

const shareClaimBodySchema = z.strictObject({ instagramHandle: instagramHandleSchema });

export function replyWithShareClaimError(error: unknown, reply: FastifyReply): FastifyReply {
  if (error instanceof ShareClaimError) {
    return reply.status(error.statusCode).send({ error: error.code, message: error.message });
  }

  throw error;
}

export const protectedPlayerShareClaimsRoutes = async (fastify: FastifyInstance) => {
  fastify.get("/players/me/share-claims", async (request, reply) => {
    try {
      return reply
        .status(200)
        .send(await getLoggedPlayerShareClaim({ userId: request.authSession!.user.id }));
    } catch (error) {
      return replyWithShareClaimError(error, reply);
    }
  });

  fastify.post("/players/me/share-claims", async (request, reply) => {
    const { instagramHandle } = shareClaimBodySchema.parse(request.body);

    try {
      return reply.status(201).send(
        await createLoggedPlayerShareClaim({
          userId: request.authSession!.user.id,
          instagramHandle,
        })
      );
    } catch (error) {
      return replyWithShareClaimError(error, reply);
    }
  });
};
