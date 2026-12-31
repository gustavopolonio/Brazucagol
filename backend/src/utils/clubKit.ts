import { z } from "zod";

// This file is the same in `backend/src/utils/clubKit.ts` and `frontend/lib/club-kit.ts` (a test of the
// backend compares them): the seed and the API write a kit with it, and the app reads it.

const colorSchema = z.string().regex(/^#[0-9a-f]{6}$/);

const stripeSchema = z.object({
  color: colorSchema,
  // Compared with the other stripes of the pattern, in any unit.
  width: z.number().positive(),
});

const solidPatternSchema = z.object({ type: z.literal("solid"), color: colorSchema });

const verticalStripesPatternSchema = z.object({
  type: z.literal("verticalStripes"),
  // One group, which is repeated around the body. The first stripe is in the middle of the front.
  stripes: z.array(stripeSchema).min(2).max(8),
  repeats: z.int().min(1).max(12),
});

const shirtPatternSchema = z.discriminatedUnion("type", [
  solidPatternSchema,
  verticalStripesPatternSchema,
  z.object({
    type: z.literal("hoops"),
    // One group, from top to bottom, which is repeated from the shoulders to the hem. Uneven hoops are one long group.
    stripes: z.array(stripeSchema).min(2).max(16),
    repeats: z.int().min(1).max(12),
  }),
  z.object({
    // Hoops that are strong under one arm and disappear on the way to the other one. They take turns, from top to bottom:
    // the first one starts under the left arm of the player and the second one, right below it, under the right arm.
    type: z.literal("fadingHoops"),
    // Of the cloth, which is what is left where a hoop has disappeared
    color: colorSchema,
    // Of a hoop where it is strongest, under the arm
    hoopColor: colorSchema,
    // How many times the two hoops are repeated from the shoulders to the hem
    repeats: z.int().min(1).max(12),
  }),
  z.object({
    type: z.literal("chestBands"),
    // Of the rest of the shirt
    color: colorSchema,
    // From top to bottom. What is between two bands is a band too.
    bands: z.array(stripeSchema).min(1).max(8),
    // Where the bands start and how much they take, as parts of the height of the shirt.
    top: z.number().min(0).max(1),
    height: z.number().positive().max(1),
  }),
  z.object({
    // One band across the front, from the left shoulder of the player to the right hip
    type: z.literal("sash"),
    // Of the rest of the shirt
    color: colorSchema,
    // Seen from the front, from left to right
    bands: z.array(stripeSchema).min(1).max(8),
    // Of all the bands together, as a part of the width of the shirt
    width: z.number().positive().max(1),
  }),
  z.object({
    // Rising to the right, for who looks at the front or at the back
    type: z.literal("diagonalStripes"),
    // One group, from top to bottom, which is repeated from the shoulders to the hem.
    stripes: z.array(stripeSchema).min(2).max(8),
    repeats: z.int().min(1).max(12),
    // The stripes disappear into this color near the hem. Null when they do not.
    fadeColor: colorSchema.nullable(),
  }),
]);

/** The home kit of a club. The crest is not here: it is the one of the club. No kit has a number on the chest. */
export const clubKitSchema = z.object({
  shirt: z.object({
    pattern: shirtPatternSchema,
    // Null when the pattern goes around the body, over the back too.
    backColor: colorSchema.nullable(),
    sleeveColor: colorSchema,
    cuffColor: colorSchema,
    collarColor: colorSchema,
    // Line or panel under each arm. `width` is a part of the turn around the body. Null when there is none.
    side: z.object({ color: colorSchema, width: z.number().positive().max(0.25) }).nullable(),
    // Of the number on the back
    numberColor: colorSchema,
    // Around that number, when the pattern would hide it. Null when it needs none.
    numberOutlineColor: colorSchema.nullable(),
    // "leftChest" is over the heart, "center" is bigger and in the middle of the chest.
    crestPosition: z.enum(["leftChest", "center"]),
    // When the shirt has the whole crest in one color. Null when it has the colors of the crest.
    crestColor: colorSchema.nullable(),
  }),
  shorts: z.object({
    pattern: z.discriminatedUnion("type", [solidPatternSchema, verticalStripesPatternSchema]),
    hemColor: colorSchema,
    // Stripe down each side
    sideColor: colorSchema,
    numberColor: colorSchema,
  }),
  socks: z.object({
    color: colorSchema,
    // The fold at the top
    bandColor: colorSchema,
  }),
});

export type ClubKit = z.infer<typeof clubKitSchema>;
export type KitStripe = z.infer<typeof stripeSchema>;
export type ShirtPattern = z.infer<typeof shirtPatternSchema>;

/** Null when there is no kit or when it cannot be read: the avatar then wears the default one. */
export function readClubKit(kit: unknown): ClubKit | null {
  return clubKitSchema.safeParse(kit).data ?? null;
}
