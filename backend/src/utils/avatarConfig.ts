import { z } from "zod";

// Structural validation only: the available options live in the frontend and change often.
const avatarIdSchema = z.string().regex(/^[a-z0-9_]{1,40}$/, "Invalid avatar option id.");
const avatarColorSchema = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, "Avatar color must be in the #RRGGBB format.");

export const avatarConfigSchema = z.strictObject({
  backgroundId: avatarIdSchema,
  bodyId: avatarIdSchema,
  eyebrowColor: avatarColorSchema,
  eyebrowId: avatarIdSchema,
  eyeColor: avatarColorSchema,
  eyeId: avatarIdSchema,
  hairId: avatarIdSchema,
  mouthId: avatarIdSchema,
  noseId: avatarIdSchema,
  skinToneId: avatarIdSchema,
  sockLengthId: avatarIdSchema,
});

export type PlayerAvatarConfig = z.infer<typeof avatarConfigSchema>;
