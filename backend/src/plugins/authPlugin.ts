import { FastifyInstance } from "fastify";
import { getRequestSession } from "@/lib/requestSession";

export async function authPlugin(fastify: FastifyInstance) {
  fastify.addHook("onRequest", async (request, reply) => {
    const session = await getRequestSession(request);

    if (!session) {
      return reply.status(401).send({ error: "Unauthorized" });
    }

    request.authSession = session;
  });
}
