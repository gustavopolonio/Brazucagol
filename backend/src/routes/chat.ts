import { FastifyInstance, type FastifyReply } from "fastify";
import { z } from "zod";
import {
  chatMessageBodySchema,
  getClubChatHistory,
  getGlobalChatHistory,
  getPrivateChatHistory,
  getPrivateConversations,
  markPrivateConversationAsRead,
  sendLoggedPlayerChatMessage,
} from "@/services/chat";
import { ChatError } from "@/services/chatError";

// `before` is a message id (`nextBefore` of the previous page).
export const historyQuerySchema = z.object({
  before: z.uuid().optional(),
  limit: z.coerce.number().int().positive().max(100).default(50),
});

const messageRequestBodySchema = z.object({ body: chatMessageBodySchema });

const playerParamsSchema = z.object({ playerId: z.uuid() });

export function replyWithChatError(error: unknown, reply: FastifyReply) {
  if (error instanceof ChatError) {
    return reply.status(error.statusCode).send(error.payload);
  }

  throw error;
}

export const protectedChatRoutes = async (fastify: FastifyInstance) => {
  fastify.get("/chat/global", async (request, reply) => {
    const { before, limit } = historyQuerySchema.parse(request.query);
    const session = request.authSession!;

    try {
      const history = await getGlobalChatHistory({
        userId: session.user.id,
        beforeMessageId: before,
        limit,
      });

      return reply.status(200).send(history);
    } catch (error) {
      return replyWithChatError(error, reply);
    }
  });

  fastify.post("/chat/global", async (request, reply) => {
    const { body } = messageRequestBodySchema.parse(request.body);
    const session = request.authSession!;

    try {
      const message = await sendLoggedPlayerChatMessage({
        userId: session.user.id,
        input: { scope: "global", body },
      });

      return reply.status(201).send({ message });
    } catch (error) {
      return replyWithChatError(error, reply);
    }
  });

  fastify.get("/chat/club", async (request, reply) => {
    const { before, limit } = historyQuerySchema.parse(request.query);
    const session = request.authSession!;

    try {
      const history = await getClubChatHistory({
        userId: session.user.id,
        beforeMessageId: before,
        limit,
      });

      return reply.status(200).send(history);
    } catch (error) {
      return replyWithChatError(error, reply);
    }
  });

  fastify.post("/chat/club", async (request, reply) => {
    const { body } = messageRequestBodySchema.parse(request.body);
    const session = request.authSession!;

    try {
      const message = await sendLoggedPlayerChatMessage({
        userId: session.user.id,
        input: { scope: "club", body },
      });

      return reply.status(201).send({ message });
    } catch (error) {
      return replyWithChatError(error, reply);
    }
  });

  fastify.get("/chat/private/conversations", async (request, reply) => {
    const session = request.authSession!;

    try {
      const conversations = await getPrivateConversations(session.user.id);

      return reply.status(200).send(conversations);
    } catch (error) {
      return replyWithChatError(error, reply);
    }
  });

  fastify.get("/chat/private/:playerId", async (request, reply) => {
    const { playerId } = playerParamsSchema.parse(request.params);
    const { before, limit } = historyQuerySchema.parse(request.query);
    const session = request.authSession!;

    try {
      const history = await getPrivateChatHistory({
        userId: session.user.id,
        otherPlayerId: playerId,
        beforeMessageId: before,
        limit,
      });

      return reply.status(200).send(history);
    } catch (error) {
      return replyWithChatError(error, reply);
    }
  });

  fastify.post("/chat/private/:playerId", async (request, reply) => {
    const { playerId } = playerParamsSchema.parse(request.params);
    const { body } = messageRequestBodySchema.parse(request.body);
    const session = request.authSession!;

    try {
      const message = await sendLoggedPlayerChatMessage({
        userId: session.user.id,
        input: { scope: "private", toPlayerId: playerId, body },
      });

      return reply.status(201).send({ message });
    } catch (error) {
      return replyWithChatError(error, reply);
    }
  });

  fastify.post("/chat/private/:playerId/read", async (request, reply) => {
    const { playerId } = playerParamsSchema.parse(request.params);
    const session = request.authSession!;

    try {
      const result = await markPrivateConversationAsRead({
        userId: session.user.id,
        otherPlayerId: playerId,
      });

      return reply.status(200).send(result);
    } catch (error) {
      return replyWithChatError(error, reply);
    }
  });
};
