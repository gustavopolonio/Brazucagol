import { FastifyInstance } from "fastify";
import { getGameStatus } from "@/services/gameStatus";

export const gameStatusRoutes = async (fastify: FastifyInstance) => {
  fastify.get("/game/status", async (request, reply) => {
    try {
      return reply.status(200).send(await getGameStatus());
    } catch (error) {
      request.log.error(error, "Failed to fetch game status");
      throw new Error(error);
    }
  });
};
