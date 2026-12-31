import { z } from "zod";
import { and, eq, isNull } from "drizzle-orm";
import { FastifyInstance } from "fastify";
import { db } from "@/lib/drizzle";
import { clubs, clubMembers, levels, playerTotalStats, players, users } from "@/db/schema";
import {
  isPlayerNameTaken,
  matchesPlayerName,
  ownPlayerColumns,
} from "@/repositories/playerRepository";
import { grantInitialTransferPass } from "@/services/initialTransferPass";
import { unlockAchievement } from "@/services/achievements";
import { getLoggedPlayerCoins } from "@/services/playerCoins";
import { getLoggedPlayerCooldowns } from "@/services/playerCooldowns";
import { getLoggedPlayerInventory } from "@/services/playerInventory";
import { publishPlayerNotification } from "@/services/notification";
import {
  getLoggedPlayerLatestNotifications,
  getLoggedPlayerUnreadNotificationsCount,
  markAllLoggedPlayerNotificationsAsRead,
  markLoggedPlayerNotificationAsRead,
} from "@/services/playerNotifications";
import { getLoggedPlayerInvite, registerPlayerInvite } from "@/services/playerInvites";
import { getLoggedPlayerProfile } from "@/services/playerProfile";
import { getLoggedPlayerPurchaseHistory } from "@/services/playerPurchaseHistory";
import { getPublicPlayerProfile } from "@/services/publicPlayerProfile";
import { useTransferPassToJoinClub } from "@/services/playerTransfer";
import {
  getLoggedPlayerPendingIncomingTransferProposals,
  getLoggedPlayerTransferProposalsPage,
} from "@/services/playerTransferProposals";
import { consumeLoggedPlayerVip } from "@/services/playerVipConsumption";
import { ActiveVipLimitError } from "@/services/vipError";
import { canCreatePlayer } from "@/lib/authorization";
import { getViolatedUniqueIndex } from "@/lib/databaseErrors";
import { avatarConfigSchema, readStoredAvatarConfig } from "@/utils/avatarConfig";
import { paginationQuerySchema } from "@/utils/pagination";

// Two requests at the same time both pass the checks of the creation or of the rename, and the database
// refuses one. The client tells the refusals apart by these messages.
const PLAYER_CONFLICTS = new Map([
  ["players_name_lower_unique", "Player name already taken."],
  ["players_user_id_unique", "Player already created for this account."],
]);

const ACCOUNT_DELETED_MESSAGE = "Account deleted.";

export const publicPlayersRoutes = async (fastify: FastifyInstance) => {
  fastify.get("/players", async (request, reply) => {
    const getPlayerQuerySchema = z.object({
      playerName: z.string().trim().min(3).max(100),
    });

    const { playerName } = getPlayerQuerySchema.parse(request.query);

    try {
      const [player] = await db
        .select({
          id: players.id,
          name: players.name,
          avatar: players.avatar,
          levelNumber: players.level,
          levelTitle: levels.title,
          levelIconUrl: levels.iconUrl,
        })
        .from(players)
        .leftJoin(levels, eq(players.level, levels.id))
        .where(matchesPlayerName(playerName))
        .limit(1);

      if (!player) {
        return reply.status(404).send({ error: "Player not found." });
      }

      const [playerStats] = await db
        .select({
          autoGoal: playerTotalStats.autoGoal,
          penaltyGoal: playerTotalStats.penaltyGoal,
          freeKickGoal: playerTotalStats.freeKickGoal,
          trailGoal: playerTotalStats.trailGoal,
          penaltyAttempts: playerTotalStats.penaltyAttempts,
          freeKickAttempts: playerTotalStats.freeKickAttempts,
          trailAttempts: playerTotalStats.trailAttempts,
        })
        .from(playerTotalStats)
        .where(eq(playerTotalStats.playerId, player.id))
        .limit(1);

      if (!playerStats) {
        return reply.status(404).send({ error: "Player stats not found." });
      }

      const totalGoals =
        playerStats.autoGoal +
        playerStats.penaltyGoal +
        playerStats.freeKickGoal +
        playerStats.trailGoal;

      const [playerClub] = await db
        .select({
          clubName: clubs.name,
          clubLogoUrl: clubs.logoUrl,
        })
        .from(clubMembers)
        .leftJoin(clubs, eq(clubMembers.clubId, clubs.id))
        .where(and(eq(clubMembers.playerId, player.id), isNull(clubMembers.leftAt)))
        .limit(1);

      if (!playerClub) {
        return reply.status(404).send({ error: "Player club not found." });
      }

      return reply.status(200).send({
        name: player.name,
        avatar: player.avatar && readStoredAvatarConfig(player.avatar),
        level: {
          number: player.levelNumber,
          title: player.levelTitle ?? null,
          iconUrl: player.levelIconUrl ?? null,
        },
        stats: {
          totalGoals,
          penaltyGoal: playerStats.penaltyGoal,
          penaltyAttempts: playerStats.penaltyAttempts,
          freeKickGoal: playerStats.freeKickGoal,
          freeKickAttempts: playerStats.freeKickAttempts,
          trailGoal: playerStats.trailGoal,
          trailAttempts: playerStats.trailAttempts,
        },
        club: playerClub.clubName
          ? {
              name: playerClub.clubName,
              logoUrl: playerClub.clubLogoUrl,
            }
          : null,
      });
    } catch (error) {
      request.log.error(error, "Failed to fetch player");
      throw new Error(error);
    }
  });

  fastify.get("/players/:playerId/profile", async (request, reply) => {
    const paramsSchema = z.object({
      playerId: z.uuid(),
    });

    const { playerId } = paramsSchema.parse(request.params);

    try {
      const profile = await getPublicPlayerProfile({ playerId });

      if (!profile) {
        return reply.status(404).send({ error: "Player not found." });
      }

      return reply.status(200).send(profile);
    } catch (error) {
      request.log.error(error, "Failed to fetch public player profile");
      throw new Error(error);
    }
  });
};

export const protectedPlayersRoutes = async (fastify: FastifyInstance) => {
  fastify.get("/players/me", async (request, reply) => {
    const session = request.authSession!;

    try {
      const profile = await getLoggedPlayerProfile({
        userId: session.user.id,
      });

      return reply.status(200).send(profile);
    } catch (error) {
      if (error instanceof Error && error.message === "Player not found.") {
        return reply.status(404).send({ error: error.message });
      }

      throw error;
    }
  });

  fastify.get("/players/me/invite", async (request, reply) => {
    const session = request.authSession!;

    try {
      const invite = await getLoggedPlayerInvite({ userId: session.user.id });

      return reply.status(200).send(invite);
    } catch (error) {
      if (error instanceof Error && error.message === "Player not found.") {
        return reply.status(404).send({ error: error.message });
      }

      throw error;
    }
  });

  fastify.get("/players/me/transfer-proposals", async (request, reply) => {
    const { page, limit } = paginationQuerySchema.parse(request.query);
    const session = request.authSession!;

    try {
      const proposalsPage = await getLoggedPlayerTransferProposalsPage({
        userId: session.user.id,
        page,
        limit,
      });

      return reply.status(200).send(proposalsPage);
    } catch (error) {
      if (error instanceof Error && error.message === "Player not found.") {
        return reply.status(404).send({ error: error.message });
      }

      throw error;
    }
  });

  fastify.get("/players/notifications", async (request, reply) => {
    const querySchema = z.object({
      limit: z.coerce.number().int().positive().max(100).default(50),
    });

    const { limit } = querySchema.parse(request.query);
    const session = request.authSession!;

    try {
      const notifications = await getLoggedPlayerLatestNotifications({
        userId: session.user.id,
        limit,
      });

      return reply.status(200).send(notifications);
    } catch (error) {
      request.log.error(error, "Failed to fetch player notifications");

      if (error instanceof Error && error.message === "Player not found.") {
        return reply.status(404).send({ error: error.message });
      }

      throw new Error(error);
    }
  });

  fastify.get("/players/notifications/unread-count", async (request, reply) => {
    const session = request.authSession!;

    try {
      const unreadCount = await getLoggedPlayerUnreadNotificationsCount({
        userId: session.user.id,
      });

      return reply.status(200).send(unreadCount);
    } catch (error) {
      request.log.error(error, "Failed to fetch unread notifications count");

      if (error instanceof Error && error.message === "Player not found.") {
        return reply.status(404).send({ error: error.message });
      }

      throw new Error(error);
    }
  });

  fastify.get("/players/transfer-proposals/incoming", async (request, reply) => {
    const session = request.authSession!;

    try {
      const proposals = await getLoggedPlayerPendingIncomingTransferProposals({
        userId: session.user.id,
      });

      return reply.status(200).send(proposals);
    } catch (error) {
      request.log.error(error, "Failed to fetch incoming transfer proposals");

      if (error instanceof Error && error.message === "Player not found.") {
        return reply.status(404).send({ error: error.message });
      }

      throw new Error(error);
    }
  });

  fastify.get("/players/purchases", async (request, reply) => {
    const session = request.authSession!;

    try {
      const purchaseHistory = await getLoggedPlayerPurchaseHistory({
        userId: session.user.id,
      });

      return reply.status(200).send(purchaseHistory);
    } catch (error) {
      request.log.error(error, "Failed to fetch player purchase history");

      if (error instanceof Error && error.message === "Player not found.") {
        return reply.status(404).send({ error: error.message });
      }

      throw new Error(error);
    }
  });

  fastify.get("/players/items", async (request, reply) => {
    const session = request.authSession!;

    try {
      const inventory = await getLoggedPlayerInventory({
        userId: session.user.id,
      });

      return reply.status(200).send(inventory);
    } catch (error) {
      request.log.error(error, "Failed to fetch player items");

      if (error instanceof Error && error.message === "Player not found.") {
        return reply.status(404).send({ error: error.message });
      }

      throw new Error(error);
    }
  });

  fastify.get("/players/me/cooldowns", async (request, reply) => {
    const session = request.authSession!;

    try {
      const playerCooldowns = await getLoggedPlayerCooldowns({
        userId: session.user.id,
      });

      return reply.status(200).send(playerCooldowns);
    } catch (error) {
      request.log.error(error, "Failed to fetch player cooldowns");

      if (error instanceof Error && error.message === "Player not found.") {
        return reply.status(404).send({ error: error.message });
      }

      throw error;
    }
  });

  fastify.get("/players/coins", async (request, reply) => {
    const session = request.authSession!;

    try {
      const playerCoins = await getLoggedPlayerCoins({
        userId: session.user.id,
      });

      return reply.status(200).send(playerCoins);
    } catch (error) {
      request.log.error(error, "Failed to fetch player coins");

      if (error instanceof Error && error.message === "Player not found.") {
        return reply.status(404).send({ error: error.message });
      }

      throw new Error(error);
    }
  });

  fastify.post("/players", async (request, reply) => {
    const createPlayerBodySchema = z.object({
      playerName: z.string().trim().min(3).max(100),
      clubId: z.uuid(),
      avatar: avatarConfigSchema.optional(),
      // A wrong code never stops the creation, not even one that is not a text
      inviteCode: z.string().optional().catch(undefined),
    });

    const { playerName, clubId, avatar, inviteCode } = createPlayerBodySchema.parse(request.body);
    const session = request.authSession!;

    if (!canCreatePlayer(session.user.role)) {
      return reply.status(403).send({ error: "Only gameplay accounts can create a player." });
    }

    if (session.user.hasPlayer) {
      return reply.status(409).send({ error: "Player already created for this account." });
    }

    try {
      const [isNameTaken, club] = await Promise.all([
        isPlayerNameTaken({ db, name: playerName }),
        db.query.clubs.findFirst({
          where: and(eq(clubs.id, clubId), isNull(clubs.deletedAt)),
        }),
      ]);

      if (isNameTaken) {
        return reply.status(409).send({ error: "Player name already taken." });
      }

      if (!club) {
        return reply.status(404).send({ error: "Club not found." });
      }

      const { player, freeTransferPass, inviteNotification } = await db.transaction(async (tx) => {
        const [createdPlayer] = await tx
          .insert(players)
          .values({
            name: playerName,
            userId: session.user.id,
            avatar,
          })
          .returning(ownPlayerColumns);

        await tx.insert(clubMembers).values({
          clubId,
          playerId: createdPlayer.id,
        });

        const updatedUsers = await tx
          .update(users)
          .set({ hasPlayer: true })
          .where(and(eq(users.id, session.user.id), isNull(users.deletedAt)))
          .returning({ id: users.id });

        // Deleted after the session was checked: the player would take the name and nobody could use it
        if (updatedUsers.length === 0) {
          throw new Error(ACCOUNT_DELETED_MESSAGE);
        }

        await tx.insert(playerTotalStats).values({
          playerId: createdPlayer.id,
        });

        const freeTransferPass = await grantInitialTransferPass({
          transaction: tx,
          playerId: createdPlayer.id,
        });

        if (!freeTransferPass.isGranted) {
          request.log.error(
            { playerId: createdPlayer.id },
            "Transfer pass item not found in store_items. Player created without the free pass."
          );
        }

        const inviteNotification = await registerPlayerInvite({
          transaction: tx,
          inviteCode,
          invitedPlayerId: createdPlayer.id,
          invitedUserId: session.user.id,
          invitedUserEmail: session.user.email,
        });

        return { player: createdPlayer, freeTransferPass, inviteNotification };
      });

      if (inviteNotification) {
        // Not awaited: a slow or unavailable Redis must not delay the answer.
        void publishPlayerNotification(inviteNotification);
      }

      await unlockAchievement(player.id, "joined_club");

      return reply.status(201).send({
        player,
        club,
        freeTransferPass,
      });
    } catch (error) {
      const conflict = PLAYER_CONFLICTS.get(getViolatedUniqueIndex(error) ?? "");

      if (conflict) {
        return reply.status(409).send({ error: conflict });
      }

      if (error instanceof Error && error.message === ACCOUNT_DELETED_MESSAGE) {
        return reply.status(401).send({ error: "Unauthorized" });
      }

      request.log.error(error, "Failed to create player");
      throw new Error(error);
    }
  });

  fastify.post("/players/items/vip/consume", async (request, reply) => {
    const bodySchema = z
      .object({
        itemId: z.uuid(),
        quantity: z.number().int().positive().optional(),
        useAll: z.boolean().optional(),
      })
      .refine((value) => value.useAll === true || value.quantity !== undefined, {
        message: "quantity is required when useAll is not true",
        path: ["quantity"],
      });

    const { itemId, quantity, useAll } = bodySchema.parse(request.body);
    const session = request.authSession!;

    try {
      const result = await consumeLoggedPlayerVip({
        userId: session.user.id,
        itemId,
        quantity,
        useAll,
      });

      return reply.status(200).send(result);
    } catch (error) {
      request.log.error(error, "Failed to consume VIP item");

      if (error instanceof ActiveVipLimitError) {
        return reply.status(error.statusCode).send(error.payload);
      }

      if (error instanceof Error) {
        if (error.message === "Player not found." || error.message === "Store item not found.") {
          return reply.status(404).send({ error: error.message });
        }

        if (
          error.message === "Provided item is not a VIP item." ||
          error.message === "VIP item has invalid durationSeconds." ||
          error.message === "Player does not have enough VIP item quantity." ||
          error.message === "Unable to consume VIP item." ||
          error.message === "Unable to extend player VIP."
        ) {
          return reply.status(400).send({ error: error.message });
        }
      }

      throw new Error(error);
    }
  });

  fastify.post("/players/items/transfer-pass/use", async (request, reply) => {
    const bodySchema = z.object({
      targetClubId: z.uuid(),
    });

    const { targetClubId } = bodySchema.parse(request.body);
    const session = request.authSession!;

    try {
      const transfer = await useTransferPassToJoinClub({
        userId: session.user.id,
        destinationClubId: targetClubId,
      });

      return reply.status(200).send(transfer);
    } catch (error) {
      request.log.error(error, "Failed to use transfer pass to change clubs");

      if (error instanceof Error) {
        if (
          error.message === "Player not found." ||
          error.message === "Destination club not found."
        ) {
          return reply.status(404).send({ error: error.message });
        }

        if (
          error.message === "Player does not belong to any club." ||
          error.message === "Player already belongs to destination club." ||
          error.message === "Player does not have enough transfer pass items." ||
          error.message === "Unable to consume transfer pass item." ||
          error.message === "Player already has a scheduled transfer." ||
          error.message === "Unable to leave current club." ||
          error.message === "Unable to schedule club transfer." ||
          error.message === "Transfer proposal is already resolved."
        ) {
          return reply.status(400).send({ error: error.message });
        }
      }

      throw new Error(error);
    }
  });

  fastify.patch("/players/:playerId", async (request, reply) => {
    const paramsSchema = z.object({
      playerId: z.uuid(),
    });

    const bodySchema = z.object({
      playerName: z.string().trim().min(3).max(100),
    });

    const { playerId } = paramsSchema.parse(request.params);
    const { playerName } = bodySchema.parse(request.body);
    const session = request.authSession!;

    try {
      const player = await db.query.players.findFirst({
        where: and(
          eq(players.id, playerId),
          eq(players.userId, session.user.id),
          isNull(players.deletedAt)
        ),
      });

      if (!player) {
        return reply.status(404).send({ error: "Player not found." });
      }

      if (await isPlayerNameTaken({ db, name: playerName, exceptPlayerId: playerId })) {
        return reply.status(409).send({ error: "Player name already taken." });
      }

      // TODO: only let update name with some item from store

      const [updatedPlayer] = await db
        .update(players)
        .set({ name: playerName })
        // Checked again: the account may have been deleted after the first query
        .where(and(eq(players.id, playerId), isNull(players.deletedAt)))
        .returning(ownPlayerColumns);

      if (!updatedPlayer) {
        return reply.status(404).send({ error: "Player not found." });
      }

      return reply.status(200).send({ player: updatedPlayer });
    } catch (error) {
      const conflict = PLAYER_CONFLICTS.get(getViolatedUniqueIndex(error) ?? "");

      if (conflict) {
        return reply.status(409).send({ error: conflict });
      }

      request.log.error(error, "Failed to update player");
      throw new Error(error);
    }
  });

  fastify.patch("/players/notifications/:notificationId/read", async (request, reply) => {
    const paramsSchema = z.object({
      notificationId: z.uuid(),
    });

    const { notificationId } = paramsSchema.parse(request.params);
    const session = request.authSession!;

    try {
      const notification = await markLoggedPlayerNotificationAsRead({
        userId: session.user.id,
        notificationId,
      });

      return reply.status(200).send(notification);
    } catch (error) {
      request.log.error(error, "Failed to mark player notification as read");

      if (
        error instanceof Error &&
        (error.message === "Player not found." || error.message === "Notification not found.")
      ) {
        return reply.status(404).send({ error: error.message });
      }

      throw new Error(error);
    }
  });

  fastify.patch("/players/notifications/read-all", async (request, reply) => {
    const session = request.authSession!;

    try {
      const result = await markAllLoggedPlayerNotificationsAsRead({
        userId: session.user.id,
      });

      return reply.status(200).send(result);
    } catch (error) {
      request.log.error(error, "Failed to mark all player notifications as read");

      if (error instanceof Error && error.message === "Player not found.") {
        return reply.status(404).send({ error: error.message });
      }

      throw new Error(error);
    }
  });
};
