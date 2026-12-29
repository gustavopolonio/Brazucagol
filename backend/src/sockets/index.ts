import { FastifyInstance } from "fastify";
import { Server } from "socket.io";
import { env } from "@/env";
import { toLoggableError } from "@/lib/errorLogging";
import {
  authenticateSocketConnection,
  handleSocketConnected,
  handleSocketDisconnected,
} from "@/sockets/handlers/connection";
import { allowSocketRequest } from "@/sockets/allowSocketRequest";
import { registerChatHandlers } from "@/sockets/handlers/chat";
import { registerGameplayHandlers } from "@/sockets/handlers/gameplay";
import { setSocketServer } from "@/sockets/emitter";
import { startLeaderboardSnapshotEmitter } from "@/sockets/emitters/leaderboardSnapshotEmitter";
import { startOnlinePlayersCountEmitter } from "@/sockets/emitters/onlinePlayersCountEmitter";
import { startAutoGoalSubscriber } from "@/sockets/autoGoalSubscriber";
import { startMatchScoreSubscriber } from "@/sockets/matchScoreSubscriber";
import { startNewsPublishedSubscriber } from "@/sockets/newsPublishedSubscriber";
import { startPlayerNotificationSubscriber } from "@/sockets/playerNotificationSubscriber";

export function startSocketServer(fastify: FastifyInstance) {
  const io = new Server(fastify.server, {
    allowRequest: allowSocketRequest,
    cors: {
      origin: env.CLIENT_URL,
      methods: ["GET", "POST"],
      credentials: true,
    },
  });

  setSocketServer(io);
  startLeaderboardSnapshotEmitter();
  startAutoGoalSubscriber();
  startMatchScoreSubscriber();
  startNewsPublishedSubscriber();
  startPlayerNotificationSubscriber();
  startOnlinePlayersCountEmitter();

  io.on("connection", async (socket) => {
    try {
      console.log("🔌 Socket attempting connection");
      const isAuthenticated = await authenticateSocketConnection(socket);

      if (!isAuthenticated) {
        console.log("❌ Socket authentication failed");
        return;
      }

      console.log("✅ Socket authenticated", socket.data.playerId);

      await handleSocketConnected(socket);
      registerGameplayHandlers(socket);
      registerChatHandlers(socket);

      socket.on("disconnect", () => {
        handleSocketDisconnected(socket);
      });
    } catch (error) {
      console.error(
        "Failed to handle socket connection",
        { socketId: socket.id, playerId: socket.data.playerId },
        toLoggableError(error)
      );
      // Never keep a half-initialized socket: without handlers it would look connected but do nothing.
      socket.disconnect();
    }
  });

  return io;
}
