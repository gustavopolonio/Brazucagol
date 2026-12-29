import { FastifyInstance } from "fastify";
import { z } from "zod";
import { db } from "@/lib/drizzle";
import { listAllTimeTopScorers } from "@/repositories/playerTotalStatsRepository";

export const rankingsRoutes = async (fastify: FastifyInstance) => {
  fastify.get("/rankings/all-time", async (request, reply) => {
    const querySchema = z.object({
      limit: z.coerce.number().int().positive().max(100).default(50),
    });

    const { limit } = querySchema.parse(request.query);

    try {
      const topScorers = await listAllTimeTopScorers({ db, limit });

      return reply.status(200).send({
        ranking: topScorers.map((topScorer, index) => ({ position: index + 1, ...topScorer })),
      });
    } catch (error) {
      request.log.error(error, "Failed to fetch all-time ranking");
      throw new Error(error);
    }
  });
};
