import { FastifyInstance } from "fastify";
import { requirePermission } from "@/lib/authorization";
import { deleteAccount } from "@/services/accountDeletion";

export const usersRoutes = async (fastify: FastifyInstance) => {
  fastify.delete(
    "/users",
    {
      onRequest: requirePermission("account.delete", "Admin accounts cannot be deleted here."),
    },
    async (request, reply) => {
      const isDeleted = await deleteAccount({ userId: request.authSession!.user.id });

      // Only when two deletions run at the same time: after the first one, the session is refused.
      if (!isDeleted) {
        return reply.status(404).send({ error: "User not found to delete." });
      }

      return reply.status(204).send();
    }
  );
};
