import { FastifyInstance } from "fastify";
import { z } from "zod";
import { replyWithChatError } from "@/routes/chat";
import { deleteChatMessage, setPlayerChatMute } from "@/services/chatModeration";

const messageParamsSchema = z.object({ messageId: z.uuid() });

export async function adminChatRoutes(fastify: FastifyInstance) {
  for (const scope of ["global", "club"] as const) {
    fastify.delete(`/admin/chat/${scope}/:messageId`, async (request, reply) => {
      const { messageId } = messageParamsSchema.parse(request.params);
      const session = request.authSession!;

      try {
        await deleteChatMessage({ scope, messageId, adminUserId: session.user.id });

        return reply.status(204).send();
      } catch (error) {
        return replyWithChatError(error, reply);
      }
    });
  }

  fastify.patch("/admin/players/:playerId/chat-mute", async (request, reply) => {
    const paramsSchema = z.object({ playerId: z.uuid() });
    const bodySchema = z.object({
      until: z.iso
        .datetime({ offset: true })
        .transform((until) => new Date(until))
        .refine((until) => until.getTime() > Date.now(), { message: "until must be in the future" })
        .nullable(),
    });

    const { playerId } = paramsSchema.parse(request.params);
    const { until } = bodySchema.parse(request.body);

    try {
      const mutedPlayer = await setPlayerChatMute({ playerId, chatMutedUntil: until });

      return reply.status(200).send(mutedPlayer);
    } catch (error) {
      return replyWithChatError(error, reply);
    }
  });
}
