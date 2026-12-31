import { FastifyInstance } from "fastify";
import { seasonsRoutes } from "@/routes/seasons";
import { adminNewsRoutes } from "@/routes/adminNews";
import { adminChatRoutes } from "@/routes/adminChat";
import { adminPaymentsRoutes } from "@/routes/adminPayments";
import { adminPlayersRoutes } from "@/routes/adminPlayers";
import { adminSeasonsRoutes } from "@/routes/adminSeasons";
import { adminShareClaimsRoutes } from "@/routes/adminShareClaims";
import { authPlugin } from "@/plugins/authPlugin";
import { requirePermission } from "@/lib/authorization";

export async function adminRoutes(fastify: FastifyInstance) {
  fastify.register(async (app) => {
    await authPlugin(app);

    app.register(async (adminScope) => {
      adminScope.addHook("onRequest", requirePermission("admin.access_panel"));

      adminScope.register(seasonsRoutes);
      adminScope.register(adminNewsRoutes);
      adminScope.register(adminChatRoutes);
      adminScope.register(adminPlayersRoutes);
      adminScope.register(adminSeasonsRoutes);
      adminScope.register(adminPaymentsRoutes);
      adminScope.register(adminShareClaimsRoutes);
    });
  });
}
