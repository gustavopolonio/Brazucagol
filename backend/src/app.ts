import Fastify from "fastify";
import fastifyCors from "@fastify/cors";
import { env } from "./env";
import { errorHandler } from "./plugins/errorHandler";
import { protectedRoutes } from "./plugins/protectedRoutes";
import { authRoutes } from "./routes/auth";
import { publicPlayersRoutes } from "./routes/players";
import { publicClubsRoutes } from "./routes/clubs";
import { cupsRoutes } from "./routes/cups";
import { leaguesRoutes } from "./routes/leagues";
import { publicNewsRoutes } from "./routes/news";
import { levelsRoutes } from "./routes/levels";
import { gameRulesRoutes } from "./routes/gameRules";
import { publicSeasonsRoutes } from "./routes/seasons";
import { competitionsRoutes } from "./routes/competitions";
import { roundsRoutes } from "./routes/rounds";
import { gameStatusRoutes } from "./routes/gameStatus";
import { rankingsRoutes } from "./routes/rankings";
import { adminRoutes } from "./plugins/adminRoutes";
import { startSocketServer } from "./sockets";
import { paymentsRoutes } from "./routes/payments";
import { syncAchievementsBestEffort } from "./services/achievements";

const fastify = Fastify({
  logger: true,
  trustProxy: env.TRUSTED_PROXIES ?? false,
});

// Configure CORS policies
fastify.register(fastifyCors, {
  origin: env.CLIENT_URL,
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization", "X-Requested-With"],
  credentials: true,
  maxAge: 86400,
});

// Non protected routes
fastify.register(authRoutes);
fastify.register(publicPlayersRoutes);
fastify.register(publicClubsRoutes);
fastify.register(cupsRoutes);
fastify.register(leaguesRoutes);
fastify.register(publicNewsRoutes);
fastify.register(levelsRoutes);
fastify.register(gameRulesRoutes);
fastify.register(publicSeasonsRoutes);
fastify.register(competitionsRoutes);
fastify.register(roundsRoutes);
fastify.register(gameStatusRoutes);
fastify.register(rankingsRoutes);
fastify.register(paymentsRoutes);

// Protected routes (logged-in users)
fastify.register(protectedRoutes);

// Admin routes (logged-in + admin)
fastify.register(adminRoutes);

startSocketServer(fastify);

void syncAchievementsBestEffort();

fastify.setErrorHandler(errorHandler);

fastify.listen({ port: env.PORT, host: env.HOST }, (err) => {
  if (err) throw err;
  console.log(`Server listening on port: ${env.PORT}`);
});
