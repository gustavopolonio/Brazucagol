import { FastifyInstance } from "fastify";
import { z } from "zod";
import { singleLineTextSchema } from "@/routes/adminNews";
import { historyQuerySchema, replyWithChatError } from "@/routes/chat";
import {
  deleteChatMessage,
  getActiveChatMutesPage,
  getClubChatMessagesForAdmin,
  getGlobalChatMessagesForAdmin,
  setPlayerChatMute,
} from "@/services/chatModeration";
import { paginationQuerySchema } from "@/utils/pagination";

const messageParamsSchema = z.object({ messageId: z.uuid() });

// `search` is a part of the message text.
const globalMessagesQuerySchema = historyQuerySchema
  .extend({ search: singleLineTextSchema.max(100).optional() })
  .strict();
const clubMessagesQuerySchema = globalMessagesQuerySchema.extend({ clubId: z.uuid().optional() });

export async function adminChatRoutes(fastify: FastifyInstance) {
  fastify.get("/admin/chat/global", async (request, reply) => {
    const { before, limit, search } = globalMessagesQuerySchema.parse(request.query);

    return reply
      .status(200)
      .send(await getGlobalChatMessagesForAdmin({ search, beforeMessageId: before, limit }));
  });

  fastify.get("/admin/chat/club", async (request, reply) => {
    const { before, limit, search, clubId } = clubMessagesQuerySchema.parse(request.query);

    return reply
      .status(200)
      .send(await getClubChatMessagesForAdmin({ clubId, search, beforeMessageId: before, limit }));
  });

  fastify.get("/admin/chat/mutes", async (request, reply) => {
    const { page, limit } = paginationQuerySchema.strict().parse(request.query);

    return reply.status(200).send(await getActiveChatMutesPage({ page, limit }));
  });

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
    const bodySchema = z
      .strictObject({
        until: z.iso
          .datetime({ offset: true })
          .transform((until) => new Date(until))
          .refine((until) => until.getTime() > Date.now(), {
            message: "until must be in the future",
          })
          .nullable(),
        reason: singleLineTextSchema.max(300).nullable().default(null),
      })
      .refine(({ until, reason }) => until !== null || reason === null, {
        message: "reason is only accepted with until",
        path: ["reason"],
      })
      .refine(({ until, reason }) => until === null || reason !== null, {
        message: "reason is required to mute",
        path: ["reason"],
      });

    const { playerId } = paramsSchema.parse(request.params);
    const { until, reason } = bodySchema.parse(request.body);
    const session = request.authSession!;

    try {
      const mutedPlayer = await setPlayerChatMute({
        playerId,
        chatMutedUntil: until,
        chatMuteReason: reason,
        adminUserId: session.user.id,
      });

      return reply.status(200).send(mutedPlayer);
    } catch (error) {
      return replyWithChatError(error, reply);
    }
  });
}
