import { FastifyInstance } from "fastify";
import { getLoggedPlayerCurrentMatch } from "@/services/currentRound";

export const protectedMatchesRoutes = async (fastify: FastifyInstance) => {
  fastify.get("/matches/current", async (request, reply) => {
    const session = request.authSession!;

    try {
      const currentMatch = await getLoggedPlayerCurrentMatch({ userId: session.user.id });

      return reply.status(200).send(currentMatch);
    } catch (error) {
      if (
        error instanceof Error &&
        (error.message === "Player not found." ||
          error.message === "Player club not found." ||
          error.message === "No current or next match found.")
      ) {
        return reply.status(404).send({ error: error.message });
      }

      request.log.error(error, "Failed to fetch current match");
      throw new Error(error);
    }
  });
};
