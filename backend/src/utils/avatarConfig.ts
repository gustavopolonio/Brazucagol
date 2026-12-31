import { z } from "zod";

/** Saved in each 3D avatar. The 2D avatars, from before it, have no version. */
export const AVATAR_CONFIG_VERSION = 2;

const MAX_SHIRT_NUMBER = 99;

// The same choices, colors and defaults as `Avatar3dConfig`, in `frontend/components/avatar3d` (a test compares
// them). The colors of the kit are not here: they come from the club, not from the player.
export const avatarConfigSchema = z.strictObject({
  version: z.literal(AVATAR_CONFIG_VERSION),
  build: z.enum(["lean", "medium", "fat"]),
  // The foot that kicks
  dominantFoot: z.enum(["right", "left"]),
  hairId: z.enum([
    "hair_bald",
    "hair_curly",
    "hair_spiky",
    "hair_round",
    "hair_buzz",
    "hair_cascao",
    "hair_waves",
    "hair_quiff",
    "hair_afro",
    "hair_mohawk",
    "hair_braids",
    "hair_dreads",
    "hair_long",
  ]),
  eyesId: z.enum(["eye_01", "eye_02", "eye_03"]),
  eyebrowId: z.enum(["eyebrow_01", "eyebrow_02"]),
  noseId: z.enum(["nose_01", "nose_02"]),
  earsId: z.enum(["ear_01", "ear_02", "ear_03"]),
  cheeksId: z.enum(["cheeks_thin", "cheeks_normal", "cheeks_full"]),
  mouthId: z.enum(["mouth_01", "mouth_02"]),
  beardId: z.enum(["none", "beard_stubble", "beard_mustache", "beard_goatee", "beard_full"]),
  shirtId: z.enum(["untucked", "tucked"]),
  sockLengthId: z.enum(["ankle", "shin", "knee"]),
  bootId: z.enum(["boot_01", "boot_02", "boot_03"]),
  skinColor: z.enum(["#f6c9a2", "#efb985", "#d99a68", "#b9784f", "#8b5638", "#6f3f2b", "#4b2a1d"]),
  hairColor: z.enum([
    "#2b2523",
    "#6b4226",
    "#a86a35",
    "#e8b878",
    "#f3d489",
    "#e4e4e4",
    "#c8372a",
    "#3f7fe0",
    "#e667b0",
  ]),
  beardColor: z.enum(["#17110f", "#2b1b12", "#54331d", "#8a5a2e", "#a8a8a8"]),
  eyeColor: z.enum(["#6b4021", "#a8682f", "#5a9bd5", "#3f8f4a", "#7d8590", "#8a56c9"]),
  bootColor: z.enum([
    "#17171c",
    "#f4f4f4",
    "#e8352e",
    "#1f4fc4",
    "#f2c21a",
    "#2fb34a",
    "#f24db3",
    "#f47b20",
  ]),
  bootAccentColor: z.enum([
    "#d4223a",
    "#f24db3",
    "#f2c21a",
    "#35d0e8",
    "#ffffff",
    "#17171c",
    "#2fb34a",
  ]),
  guardColor: z.enum([
    "#f4f4f4",
    "#17171c",
    "#e8352e",
    "#1f4fc4",
    "#f2c21a",
    "#2fb34a",
    "#f47b20",
    "#f24db3",
  ]),
  shirtNumber: z.int().min(0).max(MAX_SHIRT_NUMBER),
  // The picture behind the player. The avatars from before it do not have it: see `readStoredAvatarConfig`.
  backgroundId: z.enum(["campo", "vestiario"]),
});

export type PlayerAvatarConfig = z.infer<typeof avatarConfigSchema>;

/** A 2D avatar. Its options do not exist in the 3D one. */
type LegacyAvatarConfig = Record<string, string>;

export type StoredAvatarConfig = PlayerAvatarConfig | LegacyAvatarConfig;

export const DEFAULT_AVATAR_CONFIG: PlayerAvatarConfig = {
  version: AVATAR_CONFIG_VERSION,
  build: "medium",
  dominantFoot: "right",
  hairId: "hair_curly",
  eyesId: "eye_01",
  eyebrowId: "eyebrow_01",
  noseId: "nose_01",
  earsId: "ear_01",
  cheeksId: "cheeks_normal",
  mouthId: "mouth_01",
  beardId: "none",
  shirtId: "untucked",
  sockLengthId: "shin",
  bootId: "boot_01",
  skinColor: "#b9784f",
  hairColor: "#e8b878",
  beardColor: "#2b1b12",
  eyeColor: "#a8682f",
  bootColor: "#1f4fc4",
  bootAccentColor: "#d4223a",
  guardColor: "#f4f4f4",
  shirtNumber: 7,
  backgroundId: "campo",
};

/**
 * Every avatar read from the database goes through here, so the API only answers with the current version.
 * A 2D avatar becomes the default one. In a 3D avatar, a choice that is missing or does not exist anymore gets its
 * default, so a new choice needs neither a migration nor another version.
 */
export function readStoredAvatarConfig(storedConfig: StoredAvatarConfig): PlayerAvatarConfig {
  if (storedConfig.version !== AVATAR_CONFIG_VERSION) {
    return DEFAULT_AVATAR_CONFIG;
  }

  const storedChoices: Record<string, unknown> = storedConfig;
  const validChoices = Object.entries(avatarConfigSchema.shape)
    .filter(([key, choiceSchema]) => choiceSchema.safeParse(storedChoices[key]).success)
    .map(([key]) => [key, storedChoices[key]]);

  return { ...DEFAULT_AVATAR_CONFIG, ...Object.fromEntries(validChoices) };
}
