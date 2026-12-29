import { FastifyInstance } from "fastify";
import { z } from "zod";
import { getLeagueStandingsByDivision } from "@/services/league/standings";

export const competitionsRoutes = async (fastify: FastifyInstance) => {
  fastify.get("/competitions/:competitionId/standings", async (request, reply) => {
    const paramsSchema = z.object({
      competitionId: z.uuid(),
    });

    const { competitionId } = paramsSchema.parse(request.params);

    try {
      const leagueStandings = await getLeagueStandingsByDivision(competitionId);

      // Cups have no standings, they have a bracket.
      if (!leagueStandings) {
        return reply.status(404).send({ error: "League not found." });
      }

      return reply.status(200).send(leagueStandings);
    } catch (error) {
      request.log.error(error, "Failed to fetch competition standings");
      throw new Error(error);
    }
  });
};
