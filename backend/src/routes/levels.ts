import { FastifyInstance } from "fastify";
import { listLevels } from "@/repositories/levelsRepository";

export const levelsRoutes = async (fastify: FastifyInstance) => {
  fastify.get("/levels", async (request, reply) => {
    try {
      return reply.status(200).send({ levels: await listLevels() });
    } catch (error) {
      request.log.error(error, "Failed to fetch levels");
      throw new Error(error);
    }
  });
};
