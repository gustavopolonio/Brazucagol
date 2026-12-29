import { z } from "zod";
import { FastifyInstance } from "fastify";
import { getLoggedPlayerAchievements, getPlayerAchievements } from "@/services/achievements";

export const protectedAchievementsRoutes = async (fastify: FastifyInstance) => {
  fastify.get("/achievements", async (request, reply) => {
    const session = request.authSession!;

    try {
      const achievements = await getLoggedPlayerAchievements({ userId: session.user.id });

      return reply.status(200).send(achievements);
    } catch (error) {
      request.log.error(error, "Failed to fetch achievements");

      if (error instanceof Error && error.message === "Player not found.") {
        return reply.status(404).send({ error: error.message });
      }

      throw new Error(error);
    }
  });

  fastify.get("/players/:playerId/achievements", async (request, reply) => {
    const paramsSchema = z.object({
      playerId: z.uuid(),
    });

    const { playerId } = paramsSchema.parse(request.params);

    try {
      const achievements = await getPlayerAchievements({ playerId });

      return reply.status(200).send(achievements);
    } catch (error) {
      request.log.error(error, "Failed to fetch player achievements");

      if (error instanceof Error && error.message === "Player not found.") {
        return reply.status(404).send({ error: error.message });
      }

      throw new Error(error);
    }
  });
};
