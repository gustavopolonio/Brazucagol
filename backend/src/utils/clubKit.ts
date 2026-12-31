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
    // One group, from top to bottom, which is repeated from the shoulders to the hem.
    stripes: z.array(stripeSchema).min(2).max(8),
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
    // Thin line under each arm. Null when there is none.
    sideColor: colorSchema.nullable(),
    // Of the number on the back
    numberColor: colorSchema,
    // "leftChest" is over the heart, "center" is bigger and in the middle of the chest.
    crestPosition: z.enum(["leftChest", "center"]),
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
