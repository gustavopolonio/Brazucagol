import { FastifyInstance } from "fastify";
import { getCurrentRound } from "@/services/currentRound";

export const roundsRoutes = async (fastify: FastifyInstance) => {
  fastify.get("/rounds/current", async (request, reply) => {
    try {
      const currentRound = await getCurrentRound();

      if (!currentRound) {
        return reply.status(404).send({ error: "No current or next round found." });
      }

      return reply.status(200).send(currentRound);
    } catch (error) {
      request.log.error(error, "Failed to fetch current round");
      throw new Error(error);
    }
  });
};
