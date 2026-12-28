import { DEFAULT_AVATAR_3D_CONFIG, type Avatar3dConfig, type Avatar3dKit } from "@/components/avatar3d/avatar3dConfig";

export type GoalkeeperKit = {
  shirtColor: string;
  shortsColor: string;
  sockColor: string;
  gloveColor: string;
  // Collar, cuffs, bands of the socks and the number.
  trimColor: string;
};

// Used until the kit of the rival club is known.
export const DEFAULT_GOALKEEPER_KIT: GoalkeeperKit = {
  shirtColor: "#f2b705",
  shortsColor: "#1d1f26",
  sockColor: "#f2b705",
  gloveColor: "#f4f6f8",
  trimColor: "#1d1f26",
};

// PLACEHOLDER: the goalkeeper is a second avatar until his own model exists (#105).
export const GOALKEEPER_AVATAR_CONFIG: Avatar3dConfig = {
  ...DEFAULT_AVATAR_3D_CONFIG,
  skinColor: "#d9a07a",
  hairColor: "#2a1a12",
  beardColor: "#2a1a12",
  bootColor: "#22252d",
  bootAccentColor: "#f4f6f8",
  hairId: "hair_buzz",
  beardId: "beard_stubble",
  sockLengthId: "knee",
  shirtNumber: 1,
};

export function createGoalkeeperAvatarKit({ shirtColor, shortsColor, sockColor, trimColor }: GoalkeeperKit): Avatar3dKit {
  return {
    shirtPattern: "solid",
    shirtColor,
    shirtStripeColor: shirtColor,
    shirtTrimColor: trimColor,
    numberColor: trimColor,
    shortsPattern: "solid",
    shortsColor,
    shortsStripeColor: shortsColor,
    shortsTrimColor: shirtColor,
    sockColor,
    sockBandColor: trimColor,
  };
}
