import { FastifyInstance } from "fastify";
import { z } from "zod";
import { buyLoggedPlayerStoreItemWithCoins, getStoreCatalog } from "@/services/playerStore";

export const protectedStoreRoutes = async (fastify: FastifyInstance) => {
  fastify.get("/store/items", async (_request, reply) => {
    return reply.status(200).send(await getStoreCatalog());
  });

  fastify.post("/store/purchases", async (request, reply) => {
    const bodySchema = z.object({
      storeItemId: z.uuid(),
      quantity: z.number().int().positive(),
    });

    const { storeItemId, quantity } = bodySchema.parse(request.body);
    const session = request.authSession!;

    try {
      const purchase = await buyLoggedPlayerStoreItemWithCoins({
        userId: session.user.id,
        storeItemId,
        quantity,
      });

      return reply.status(201).send(purchase);
    } catch (error) {
      if (error instanceof Error) {
        if (error.message === "Player not found." || error.message === "Store item not found.") {
          return reply.status(404).send({ error: error.message });
        }

        if (error.message === "Player does not have enough coins.") {
          return reply.status(402).send({ error: error.message });
        }

        if (
          error.message === "Store item is not available in store." ||
          error.message === "Store item cannot be purchased with player coins." ||
          error.message === "Store item does not have a coin price." ||
          error.message === "totalPrice must be a positive integer." ||
          error.message === "Unable to complete player item purchase."
        ) {
          return reply.status(400).send({ error: error.message });
        }
      }

      throw error;
    }
  });
};
