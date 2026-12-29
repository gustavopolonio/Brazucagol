import { FastifyInstance } from "fastify";
import { z } from "zod";
import { getTransferMarketClubsPage } from "@/services/transferMarket";
import { getLatestTransferMovements } from "@/services/transferMovements";
import { paginationQuerySchema } from "@/utils/pagination";

export const protectedTransferMarketRoutes = async (fastify: FastifyInstance) => {
  fastify.get("/transfer-market/clubs", async (request, reply) => {
    const querySchema = paginationQuerySchema.extend({
      search: z.string().trim().max(100).optional(),
    });

    const { page, limit, search } = querySchema.parse(request.query);
    const session = request.authSession!;

    try {
      const clubsPage = await getTransferMarketClubsPage({
        userId: session.user.id,
        page,
        limit,
        search,
      });

      return reply.status(200).send(clubsPage);
    } catch (error) {
      if (error instanceof Error) {
        if (error.message === "Player not found.") {
          return reply.status(404).send({ error: error.message });
        }

        if (error.message === "Player does not belong to any club.") {
          return reply.status(403).send({ error: error.message });
        }
      }

      throw error;
    }
  });

  // Latest completed transfers between clubs. Response: `transferMovementsSchema`.
  fastify.get("/transfer-market/movements", async (request, reply) => {
    const { limit } = paginationQuerySchema.pick({ limit: true }).parse(request.query);

    return reply.status(200).send(await getLatestTransferMovements({ limit }));
  });
};
