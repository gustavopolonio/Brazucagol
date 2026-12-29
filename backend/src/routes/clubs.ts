import { FastifyInstance } from "fastify";
import { z } from "zod";
import { and, desc, eq, isNull } from "drizzle-orm";
import { db } from "@/lib/drizzle";
import { clubMembers, clubs, levels, players } from "@/db/schema";
import { getRequestSession } from "@/lib/requestSession";
import { getClubCoins } from "@/services/clubCoins";
import { getClubDetails, getClubsPage } from "@/services/clubDirectory";
import { getClubInventory } from "@/services/clubInventory";
import { getClubItemTransferHistory } from "@/services/clubItemTransferHistory";
import { getClubPurchaseHistory } from "@/services/clubPurchaseHistory";
import { giveClubItem } from "@/services/clubItemGive";
import {
  claimClubPresidencyForUser,
  resignClubPresidencyForUser,
} from "@/services/clubPresidencyManagement";
import {
  assignClubRoleForUser,
  removeClubRoleForUser,
  removeOwnClubRoleForUser,
} from "@/services/clubRoleManagement";
import { getClubSentTransferProposalsPage } from "@/services/clubSentTransferProposals";
import { buyClubStoreItemWithCoins } from "@/services/clubStorePurchase";
import { getClubCupSquad, setClubCupSquad } from "@/services/cup/squad";
import { readStoredAvatarConfig } from "@/utils/avatarConfig";
import { paginationQuerySchema } from "@/utils/pagination";

export const publicClubsRoutes = async (fastify: FastifyInstance) => {
  fastify.get("/clubs", async (request, reply) => {
    const getClubsQuerySchema = paginationQuerySchema.extend({
      search: z.string().trim().max(100).optional(),
    });

    const { page, limit, search } = getClubsQuerySchema.parse(request.query);

    try {
      return reply.status(200).send(await getClubsPage({ page, limit, search }));
    } catch (error) {
      request.log.error(error, "Failed to fetch clubs");
      throw new Error(error);
    }
  });

  fastify.get("/clubs/:clubId", async (request, reply) => {
    const getClubParamsSchema = z.object({
      clubId: z.uuid(),
    });

    const { clubId } = getClubParamsSchema.parse(request.params);

    try {
      // The session is optional: it only unlocks the club resources for its own members.
      const session = await getRequestSession(request);
      const club = await getClubDetails({ clubId, userId: session?.user.id ?? null });

      if (!club) {
        return reply.status(404).send({ error: "Club not found." });
      }

      return reply.status(200).send(club);
    } catch (error) {
      request.log.error(error, "Failed to fetch club");
      throw new Error(error);
    }
  });

  fastify.get("/clubs/:clubId/players", async (request, reply) => {
    const getClubPlayersParamsSchema = z.object({
      clubId: z.uuid(),
    });

    const { clubId } = getClubPlayersParamsSchema.parse(request.params);

    try {
      const club = await db.query.clubs.findFirst({
        where: eq(clubs.id, clubId),
      });

      if (!club) {
        return reply.status(404).send({ error: "Club not found." });
      }

      const clubPlayers = await db
        .select({
          id: players.id,
          name: players.name,
          avatar: players.avatar,
          role: clubMembers.role,
          levelIconUrl: levels.iconUrl,
        })
        .from(clubMembers)
        .innerJoin(players, eq(clubMembers.playerId, players.id))
        .leftJoin(levels, eq(players.level, levels.id))
        .where(
          and(eq(clubMembers.clubId, clubId), isNull(clubMembers.leftAt), isNull(players.deletedAt))
        )
        .orderBy(desc(players.level));

      return reply.status(200).send({
        players: clubPlayers.map((player) => ({
          ...player,
          avatar: player.avatar && readStoredAvatarConfig(player.avatar),
        })),
      });
    } catch (error) {
      request.log.error(error, "Failed to fetch club players");
      throw new Error(error);
    }
  });
};

export const protectedClubsRoutes = async (fastify: FastifyInstance) => {
  fastify.get("/clubs/:clubId/items", async (request, reply) => {
    const getClubItemsParamsSchema = z.object({
      clubId: z.uuid(),
    });

    const { clubId } = getClubItemsParamsSchema.parse(request.params);
    const session = request.authSession!;

    try {
      const inventory = await getClubInventory({
        userId: session.user.id,
        clubId,
      });

      return reply.status(200).send(inventory);
    } catch (error) {
      request.log.error(error, "Failed to fetch club items inventory");

      if (error instanceof Error) {
        if (error.message === "Club not found.") {
          return reply.status(404).send({ error: error.message });
        }

        if (
          error.message === "Actor player not found." ||
          error.message === "Actor player does not belong to this club." ||
          error.message === "Actor does not have permission to access this club resource."
        ) {
          return reply.status(403).send({ error: error.message });
        }
      }

      throw new Error(error);
    }
  });

  fastify.get("/clubs/:clubId/coins", async (request, reply) => {
    const getClubCoinsParamsSchema = z.object({
      clubId: z.uuid(),
    });

    const { clubId } = getClubCoinsParamsSchema.parse(request.params);
    const session = request.authSession!;

    try {
      const clubCoins = await getClubCoins({
        userId: session.user.id,
        clubId,
      });

      return reply.status(200).send(clubCoins);
    } catch (error) {
      request.log.error(error, "Failed to fetch club coins");

      if (error instanceof Error) {
        if (error.message === "Club not found.") {
          return reply.status(404).send({ error: error.message });
        }

        if (
          error.message === "Actor player not found." ||
          error.message === "Actor player does not belong to this club." ||
          error.message === "Actor does not have permission to access this club resource."
        ) {
          return reply.status(403).send({ error: error.message });
        }
      }

      throw new Error(error);
    }
  });

  fastify.get("/clubs/:clubId/purchases", async (request, reply) => {
    const getClubPurchasesParamsSchema = z.object({
      clubId: z.uuid(),
    });

    const { clubId } = getClubPurchasesParamsSchema.parse(request.params);
    const session = request.authSession!;

    try {
      const purchaseHistory = await getClubPurchaseHistory({
        userId: session.user.id,
        clubId,
      });

      return reply.status(200).send(purchaseHistory);
    } catch (error) {
      request.log.error(error, "Failed to fetch club purchase history");

      if (error instanceof Error) {
        if (error.message === "Club not found.") {
          return reply.status(404).send({ error: error.message });
        }

        if (
          error.message === "Actor player not found." ||
          error.message === "Actor player does not belong to this club."
        ) {
          return reply.status(403).send({ error: error.message });
        }
      }

      throw new Error(error);
    }
  });

  fastify.get("/clubs/:clubId/item-transfers", async (request, reply) => {
    const getClubItemTransfersParamsSchema = z.object({
      clubId: z.uuid(),
    });

    const { clubId } = getClubItemTransfersParamsSchema.parse(request.params);
    const session = request.authSession!;

    try {
      const transferHistory = await getClubItemTransferHistory({
        userId: session.user.id,
        clubId,
      });

      return reply.status(200).send(transferHistory);
    } catch (error) {
      request.log.error(error, "Failed to fetch club item transfer history");

      if (error instanceof Error) {
        if (error.message === "Club not found.") {
          return reply.status(404).send({ error: error.message });
        }

        if (
          error.message === "Actor player not found." ||
          error.message === "Actor player does not belong to this club."
        ) {
          return reply.status(403).send({ error: error.message });
        }
      }

      throw new Error(error);
    }
  });

  fastify.get("/clubs/:clubId/transfer-proposals", async (request, reply) => {
    const getClubTransferProposalsParamsSchema = z.object({
      clubId: z.uuid(),
    });

    const { clubId } = getClubTransferProposalsParamsSchema.parse(request.params);
    const { page, limit } = paginationQuerySchema.parse(request.query);
    const session = request.authSession!;

    try {
      const proposalsPage = await getClubSentTransferProposalsPage({
        userId: session.user.id,
        clubId,
        page,
        limit,
      });

      return reply.status(200).send(proposalsPage);
    } catch (error) {
      request.log.error(error, "Failed to fetch club sent transfer proposals");

      if (error instanceof Error) {
        if (error.message === "Club not found.") {
          return reply.status(404).send({ error: error.message });
        }

        if (
          error.message === "Actor player not found." ||
          error.message === "Actor player does not belong to this club." ||
          error.message === "Actor does not have permission to access this club resource."
        ) {
          return reply.status(403).send({ error: error.message });
        }
      }

      throw new Error(error);
    }
  });

  fastify.post("/clubs/:clubId/items/purchase", async (request, reply) => {
    const buyClubItemParamsSchema = z.object({
      clubId: z.uuid(),
    });

    const buyClubItemBodySchema = z.object({
      storeItemId: z.uuid(),
      quantity: z.number().int().positive(),
    });

    const { clubId } = buyClubItemParamsSchema.parse(request.params);
    const { storeItemId, quantity } = buyClubItemBodySchema.parse(request.body);
    const session = request.authSession!;

    try {
      const purchase = await buyClubStoreItemWithCoins({
        userId: session.user.id,
        clubId,
        storeItemId,
        quantity,
      });

      return reply.status(200).send(purchase);
    } catch (error) {
      request.log.error(error, "Failed to buy club item with coins");

      if (error instanceof Error) {
        if (error.message === "Store item not found." || error.message === "Club not found.") {
          return reply.status(404).send({ error: error.message });
        }

        if (
          error.message === "Actor player not found." ||
          error.message === "Actor player does not belong to this club." ||
          error.message === "Actor does not have permission to manage club economy." ||
          error.message === "Actor does not have permission to manage VIP items."
        ) {
          return reply.status(403).send({ error: error.message });
        }

        if (
          error.message === "Store item is not available in store." ||
          error.message === "Store item cannot be purchased with club coins." ||
          error.message === "Store item does not have a coin price." ||
          error.message === "Club does not have enough coins." ||
          error.message === "Unable to complete club item purchase."
        ) {
          return reply.status(400).send({ error: error.message });
        }
      }

      throw new Error(error);
    }
  });

  fastify.post("/clubs/:clubId/items/give", async (request, reply) => {
    const giveClubItemParamsSchema = z.object({
      clubId: z.uuid(),
    });

    const giveClubItemBodySchema = z.object({
      targetPlayerId: z.uuid(),
      itemId: z.uuid(),
      quantity: z.number().int().positive(),
      reason: z.string().trim().min(1).max(255),
    });

    const { clubId } = giveClubItemParamsSchema.parse(request.params);
    const { targetPlayerId, itemId, quantity, reason } = giveClubItemBodySchema.parse(request.body);
    const session = request.authSession!;

    try {
      const transfer = await giveClubItem({
        userId: session.user.id,
        clubId,
        targetPlayerId,
        itemId,
        quantity,
        reason,
      });

      return reply.status(200).send(transfer);
    } catch (error) {
      request.log.error(error, "Failed to give club item to player");

      if (error instanceof Error) {
        if (error.message === "Item not found.") {
          return reply.status(404).send({ error: error.message });
        }

        if (
          error.message === "Actor player not found." ||
          error.message === "Actor player does not belong to this club." ||
          error.message === "Actor does not have permission to manage club economy." ||
          error.message === "Actor does not have permission to manage VIP items."
        ) {
          return reply.status(403).send({ error: error.message });
        }

        if (
          error.message === "Target player does not belong to this club." ||
          error.message === "Club does not have enough item quantity." ||
          error.message === "Unable to update club item quantity."
        ) {
          return reply.status(400).send({ error: error.message });
        }
      }

      throw new Error(error);
    }
  });

  fastify.post("/clubs/:clubId/roles/assign", async (request, reply) => {
    const assignClubRoleParamsSchema = z.object({
      clubId: z.uuid(),
    });

    const assignClubRoleBodySchema = z.object({
      targetPlayerId: z.uuid(),
      roleToAssign: z.enum(["vice_president", "director", "captain"]),
    });

    const { clubId } = assignClubRoleParamsSchema.parse(request.params);
    const { targetPlayerId, roleToAssign } = assignClubRoleBodySchema.parse(request.body);
    const session = request.authSession!;

    try {
      const roleChange = await assignClubRoleForUser({
        userId: session.user.id,
        clubId,
        targetPlayerId,
        roleToAssign,
      });

      return reply.status(200).send(roleChange);
    } catch (error) {
      request.log.error(error, "Failed to assign club role");

      if (error instanceof Error) {
        if (
          error.message === "Actor player not found." ||
          error.message === "Actor does not have permission to assign this role." ||
          error.message === "Actor player does not belong to this club."
        ) {
          return reply.status(403).send({ error: error.message });
        }

        if (
          error.message === "Target player does not belong to this club." ||
          error.message === "Target player already has a scheduled transfer." ||
          error.message === "Cannot assign or replace the president role." ||
          error.message === "Target player already has this role." ||
          error.message === "Role limit reached for vice_president." ||
          error.message === "Role limit reached for director." ||
          error.message === "Role limit reached for captain." ||
          error.message === "Failed to assign role to target player."
        ) {
          return reply.status(400).send({ error: error.message });
        }
      }

      throw new Error(error);
    }
  });

  fastify.post("/clubs/:clubId/roles/remove", async (request, reply) => {
    const removeClubRoleParamsSchema = z.object({
      clubId: z.uuid(),
    });

    const removeClubRoleBodySchema = z.object({
      targetPlayerId: z.uuid(),
    });

    const { clubId } = removeClubRoleParamsSchema.parse(request.params);
    const { targetPlayerId } = removeClubRoleBodySchema.parse(request.body);
    const session = request.authSession!;

    try {
      const roleChange = await removeClubRoleForUser({
        userId: session.user.id,
        clubId,
        targetPlayerId,
      });

      return reply.status(200).send(roleChange);
    } catch (error) {
      request.log.error(error, "Failed to remove club role");

      if (error instanceof Error) {
        if (
          error.message === "Actor player not found." ||
          error.message === "Actor does not have permission to remove this role." ||
          error.message === "Actor player does not belong to this club."
        ) {
          return reply.status(403).send({ error: error.message });
        }

        if (
          error.message === "Use the self role removal flow for your own role." ||
          error.message === "Target player does not belong to this club." ||
          error.message === "Cannot remove president role." ||
          error.message === "Target player already has default role." ||
          error.message === "Failed to remove target role."
        ) {
          return reply.status(400).send({ error: error.message });
        }
      }

      throw new Error(error);
    }
  });

  fastify.post("/clubs/:clubId/roles/self-remove", async (request, reply) => {
    const removeOwnClubRoleParamsSchema = z.object({
      clubId: z.uuid(),
    });

    const { clubId } = removeOwnClubRoleParamsSchema.parse(request.params);
    const session = request.authSession!;

    try {
      const roleChange = await removeOwnClubRoleForUser({
        userId: session.user.id,
        clubId,
      });

      return reply.status(200).send(roleChange);
    } catch (error) {
      request.log.error(error, "Failed to self remove club role");

      if (error instanceof Error) {
        if (
          error.message === "Actor player not found." ||
          error.message === "Actor player does not belong to this club."
        ) {
          return reply.status(403).send({ error: error.message });
        }

        if (
          error.message === "Cannot remove president role." ||
          error.message === "Target player already has default role." ||
          error.message === "Failed to remove target role."
        ) {
          return reply.status(400).send({ error: error.message });
        }
      }

      throw new Error(error);
    }
  });

  fastify.post("/clubs/:clubId/presidency/claim", async (request, reply) => {
    const claimClubPresidencyParamsSchema = z.object({
      clubId: z.uuid(),
    });

    const { clubId } = claimClubPresidencyParamsSchema.parse(request.params);
    const session = request.authSession!;

    try {
      const presidencyChange = await claimClubPresidencyForUser({
        userId: session.user.id,
        clubId,
      });

      return reply.status(200).send(presidencyChange);
    } catch (error) {
      request.log.error(error, "Failed to claim club presidency");

      if (error instanceof Error) {
        if (error.message === "Actor player not found." || error.message === "Player not found.") {
          return reply.status(404).send({ error: error.message });
        }

        if (
          error.message === "Player does not belong to this club." ||
          error.message === "Player already has a scheduled transfer." ||
          error.message === "Player needs an active VIP to claim presidency." ||
          error.message === "Club already has a president." ||
          error.message ===
            "Player has been inactive for too many days with rounds to claim presidency." ||
          error.message === "Unable to assign presidency role."
        ) {
          return reply.status(400).send({ error: error.message });
        }
      }

      throw new Error(error);
    }
  });

  fastify.post("/clubs/:clubId/presidency/resign", async (request, reply) => {
    const resignClubPresidencyParamsSchema = z.object({
      clubId: z.uuid(),
    });

    const { clubId } = resignClubPresidencyParamsSchema.parse(request.params);
    const session = request.authSession!;

    try {
      const presidencyChange = await resignClubPresidencyForUser({
        userId: session.user.id,
        clubId,
      });

      return reply.status(200).send(presidencyChange);
    } catch (error) {
      request.log.error(error, "Failed to resign club presidency");

      if (error instanceof Error) {
        if (error.message === "Actor player not found.") {
          return reply.status(404).send({ error: error.message });
        }

        if (
          error.message === "Actor player does not belong to this club." ||
          error.message === "Only the current president can make presidency available." ||
          error.message === "Unable to remove president role."
        ) {
          return reply.status(400).send({ error: error.message });
        }
      }

      throw new Error(error);
    }
  });

  fastify.get("/clubs/:clubId/cups/:competitionId/squad", async (request, reply) => {
    const getClubCupSquadParamsSchema = z.object({
      clubId: z.uuid(),
      competitionId: z.uuid(),
    });

    const { clubId, competitionId } = getClubCupSquadParamsSchema.parse(request.params);
    const session = request.authSession!;

    try {
      const cupSquad = await getClubCupSquad({
        userId: session.user.id,
        clubId,
        competitionId,
      });

      return reply.status(200).send(cupSquad);
    } catch (error) {
      request.log.error(error, "Failed to fetch club cup squad");

      if (error instanceof Error) {
        if (error.message === "Club not found." || error.message === "Competition not found.") {
          return reply.status(404).send({ error: error.message });
        }

        if (
          error.message === "Actor player not found." ||
          error.message === "Actor player does not belong to this club."
        ) {
          return reply.status(403).send({ error: error.message });
        }

        if (error.message === "Competition does not use squads.") {
          return reply.status(400).send({ error: error.message });
        }
      }

      throw new Error(error);
    }
  });

  fastify.put("/clubs/:clubId/cups/:competitionId/squad", async (request, reply) => {
    const setClubCupSquadParamsSchema = z.object({
      clubId: z.uuid(),
      competitionId: z.uuid(),
    });

    const setClubCupSquadBodySchema = z.object({
      // Lower case like the ids in the database, so the same player cannot be sent twice
      playerIds: z.array(z.uuid().toLowerCase()),
    });

    const { clubId, competitionId } = setClubCupSquadParamsSchema.parse(request.params);
    const { playerIds } = setClubCupSquadBodySchema.parse(request.body);
    const session = request.authSession!;

    try {
      const cupSquad = await setClubCupSquad({
        userId: session.user.id,
        clubId,
        competitionId,
        playerIds,
      });

      return reply.status(200).send(cupSquad);
    } catch (error) {
      request.log.error(error, "Failed to change club cup squad");

      if (error instanceof Error) {
        if (error.message === "Club not found." || error.message === "Competition not found.") {
          return reply.status(404).send({ error: error.message });
        }

        if (
          error.message === "Actor player not found." ||
          error.message === "Actor player does not belong to this club." ||
          error.message === "Actor does not have permission to manage the cup squad."
        ) {
          return reply.status(403).send({ error: error.message });
        }

        if (
          error.message === "Competition does not use squads." ||
          error.message === "Cup squad has too many players." ||
          error.message === "Cup squad has duplicate players." ||
          error.message === "Cup squad has players that do not belong to this club."
        ) {
          return reply.status(400).send({ error: error.message });
        }

        if (error.message === "Cup squad cannot be changed while the club is playing.") {
          return reply.status(409).send({ error: error.message });
        }
      }

      throw new Error(error);
    }
  });
};
