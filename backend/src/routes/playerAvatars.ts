import { FastifyInstance, type FastifyReply, type FastifyRequest } from "fastify";
import { z } from "zod";
import {
  deleteLoggedPlayerSavedAvatar,
  equipLoggedPlayerSavedAvatar,
  getLoggedPlayerAvatar,
  getLoggedPlayerSavedAvatars,
  saveLoggedPlayerAvatar,
  setLoggedPlayerAvatar,
  updateLoggedPlayerSavedAvatar,
} from "@/services/playerAvatars";
import { avatarConfigSchema } from "@/utils/avatarConfig";

// An avatar has less than 1 KB. A larger request is refused with 413, without being parsed.
const writeOptions = { bodyLimit: 4 * 1024 };

const savedAvatarParamsSchema = z.object({
  avatarId: z.uuid(),
});

const savedAvatarNameSchema = z
  .string()
  .trim()
  .min(1)
  .max(40)
  .regex(new RegExp("^\\P{Cc}*$", "u"), "name must not contain control characters");

function handleAvatarError(
  request: FastifyRequest,
  reply: FastifyReply,
  error: unknown,
  logMessage: string
) {
  request.log.error(error, logMessage);

  if (error instanceof Error) {
    if (error.message === "Player not found." || error.message === "Saved avatar not found.") {
      return reply.status(404).send({ error: error.message });
    }

    if (
      error.message === "Saved avatars limit reached." ||
      error.message === "Saved avatar name already used."
    ) {
      return reply.status(409).send({ error: error.message });
    }
  }

  throw error;
}

export const protectedPlayerAvatarsRoutes = async (fastify: FastifyInstance) => {
  fastify.get("/players/me/avatar", async (request, reply) => {
    const session = request.authSession!;

    try {
      return reply.status(200).send(await getLoggedPlayerAvatar({ userId: session.user.id }));
    } catch (error) {
      return handleAvatarError(request, reply, error, "Failed to fetch player avatar");
    }
  });

  fastify.put("/players/me/avatar", writeOptions, async (request, reply) => {
    const bodySchema = z.strictObject({
      avatar: avatarConfigSchema,
    });

    const { avatar } = bodySchema.parse(request.body);
    const session = request.authSession!;

    try {
      const result = await setLoggedPlayerAvatar({ userId: session.user.id, avatar });

      return reply.status(200).send(result);
    } catch (error) {
      return handleAvatarError(request, reply, error, "Failed to update player avatar");
    }
  });

  fastify.get("/players/me/avatars", async (request, reply) => {
    const session = request.authSession!;

    try {
      return reply.status(200).send(await getLoggedPlayerSavedAvatars({ userId: session.user.id }));
    } catch (error) {
      return handleAvatarError(request, reply, error, "Failed to fetch saved avatars");
    }
  });

  fastify.post("/players/me/avatars", writeOptions, async (request, reply) => {
    const bodySchema = z.strictObject({
      name: savedAvatarNameSchema,
      config: avatarConfigSchema,
    });

    const { name, config } = bodySchema.parse(request.body);
    const session = request.authSession!;

    try {
      const result = await saveLoggedPlayerAvatar({ userId: session.user.id, name, config });

      return reply.status(201).send(result);
    } catch (error) {
      return handleAvatarError(request, reply, error, "Failed to save avatar");
    }
  });

  fastify.patch("/players/me/avatars/:avatarId", writeOptions, async (request, reply) => {
    const bodySchema = z
      .strictObject({
        name: savedAvatarNameSchema.optional(),
        config: avatarConfigSchema.optional(),
      })
      .refine((value) => value.name !== undefined || value.config !== undefined, {
        message: "name or config is required",
      });

    const { avatarId } = savedAvatarParamsSchema.parse(request.params);
    const { name, config } = bodySchema.parse(request.body);
    const session = request.authSession!;

    try {
      const result = await updateLoggedPlayerSavedAvatar({
        userId: session.user.id,
        avatarId,
        name,
        config,
      });

      return reply.status(200).send(result);
    } catch (error) {
      return handleAvatarError(request, reply, error, "Failed to update saved avatar");
    }
  });

  fastify.delete("/players/me/avatars/:avatarId", async (request, reply) => {
    const { avatarId } = savedAvatarParamsSchema.parse(request.params);
    const session = request.authSession!;

    try {
      await deleteLoggedPlayerSavedAvatar({ userId: session.user.id, avatarId });

      return reply.status(204).send();
    } catch (error) {
      return handleAvatarError(request, reply, error, "Failed to delete saved avatar");
    }
  });

  fastify.post("/players/me/avatars/:avatarId/equip", async (request, reply) => {
    const { avatarId } = savedAvatarParamsSchema.parse(request.params);
    const session = request.authSession!;

    try {
      const result = await equipLoggedPlayerSavedAvatar({ userId: session.user.id, avatarId });

      return reply.status(200).send(result);
    } catch (error) {
      return handleAvatarError(request, reply, error, "Failed to equip saved avatar");
    }
  });
};
