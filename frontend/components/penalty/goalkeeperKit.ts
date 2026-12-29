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

/** The players of the wall are copies of the goalkeeper in the kit of the other players of the rival. */
export type WallKit = Omit<GoalkeeperKit, "gloveColor">;

// Used until the kit of the rival club is known.
export const DEFAULT_WALL_KIT: WallKit = {
  shirtColor: "#ffffff",
  shortsColor: "#1d2f6f",
  sockColor: "#ffffff",
  trimColor: "#1d2f6f",
};

export type WallPlayerLook = { skinColor: string; hairColor: string; bootColor: string; shirtNumber: number };

// So that they are not the same man four times.
export const WALL_PLAYER_LOOKS: readonly WallPlayerLook[] = [
  { skinColor: "#d9a07a", hairColor: "#2a1a12", bootColor: "#22252d", shirtNumber: 4 },
  { skinColor: "#8a5a3c", hairColor: "#17100c", bootColor: "#d92b2b", shirtNumber: 5 },
  { skinColor: "#e8b48c", hairColor: "#7a4a22", bootColor: "#22252d", shirtNumber: 8 },
  { skinColor: "#5f3b26", hairColor: "#120d0a", bootColor: "#f2f2f2", shirtNumber: 9 },
];

// Names of the materials of his model.
export function getGoalkeeperKitColors({ shirtColor, shortsColor, sockColor, gloveColor, trimColor }: GoalkeeperKit): Record<string, string> {
  return {
    gk_shirt: shirtColor,
    gk_shorts: shortsColor,
    gk_sock: sockColor,
    gk_glove: gloveColor,
    gk_trim: trimColor,
    number: trimColor,
  };
}

/** With the color of the skin the gloves look like hands. */
export function getWallPlayerColors(kit: WallKit, { skinColor, hairColor, bootColor }: WallPlayerLook): Record<string, string> {
  return {
    ...getGoalkeeperKitColors({ ...kit, gloveColor: skinColor }),
    skin: skinColor,
    hair: hairColor,
    hair_fade: hairColor,
    brow: hairColor,
    boot: bootColor,
  };
}
