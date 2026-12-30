import { FastifyInstance } from "fastify";
import { db } from "@/lib/drizzle";
import { countPlayersByName, searchPlayersByName } from "@/repositories/playerRepository";
import { singleLineTextSchema } from "@/routes/adminNews";
import { getPaginationOffset, paginationQuerySchema } from "@/utils/pagination";

// `search` is a part of the player name.
const playersQuerySchema = paginationQuerySchema
  .extend({ search: singleLineTextSchema.max(100) })
  .strict();

export async function adminPlayersRoutes(fastify: FastifyInstance) {
  fastify.get("/admin/players", async (request, reply) => {
    const { search, page, limit } = playersQuerySchema.parse(request.query);

    const [players, total] = await Promise.all([
      searchPlayersByName({ db, search, limit, offset: getPaginationOffset({ page, limit }) }),
      countPlayersByName({ db, search }),
    ]);

    return reply.status(200).send({ players, page, limit, total });
  });
}
