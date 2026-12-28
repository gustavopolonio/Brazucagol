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
