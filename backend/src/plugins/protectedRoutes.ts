import { protectedAchievementsRoutes } from "@/routes/achievements";
import { protectedPaymentsRoutes } from "@/routes/payments";
import { protectedPlayersRoutes } from "@/routes/players";
import { protectedPlayerAvatarsRoutes } from "@/routes/playerAvatars";
import { protectedPlayerShareClaimsRoutes } from "@/routes/playerShareClaims";
import { protectedStoreRoutes } from "@/routes/store";
import { protectedTransferMarketRoutes } from "@/routes/transferMarket";
import { protectedTransferProposalRoutes } from "@/routes/transferProposals";
import { usersRoutes } from "@/routes/users";
import { protectedMatchesRoutes } from "@/routes/matches";
import { protectedClubsRoutes } from "@/routes/clubs";
import { protectedChatRoutes } from "@/routes/chat";
import { FastifyInstance } from "fastify";
import { authPlugin } from "@/plugins/authPlugin";
import { requirePermission } from "@/lib/authorization";

export async function protectedRoutes(fastify: FastifyInstance) {
  // Auth middleware
  fastify.register(async (app) => {
    await authPlugin(app);

    app.register(async (gameplayScope) => {
      gameplayScope.addHook(
        "onRequest",
        requirePermission("gameplay.access", "Admin accounts cannot create a player or play.")
      );

      gameplayScope.register(protectedPlayersRoutes);
      gameplayScope.register(protectedPlayerAvatarsRoutes);
      gameplayScope.register(protectedPlayerShareClaimsRoutes);
      gameplayScope.register(protectedClubsRoutes);
      gameplayScope.register(protectedMatchesRoutes);
      gameplayScope.register(protectedTransferProposalRoutes);
      gameplayScope.register(protectedChatRoutes);
      gameplayScope.register(protectedAchievementsRoutes);
      gameplayScope.register(protectedStoreRoutes);
      gameplayScope.register(protectedPaymentsRoutes);
      gameplayScope.register(protectedTransferMarketRoutes);
    });

    app.register(usersRoutes);
  });
}
