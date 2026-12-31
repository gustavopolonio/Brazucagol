import { FastifyInstance } from "fastify";
import { getGameRules } from "@/services/gameRules";

// The same answer for everybody. Short, because the admin can edit the rules of a cup at any time.
const CACHE_CONTROL = "public, max-age=60";

export const gameRulesRoutes = async (fastify: FastifyInstance) => {
  fastify.get("/game-rules", async (request, reply) => {
    try {
      const gameRules = await getGameRules();

      return reply.header("cache-control", CACHE_CONTROL).status(200).send(gameRules);
    } catch (error) {
      request.log.error(error, "Failed to fetch game rules");
      throw new Error(error);
    }
  });
};
