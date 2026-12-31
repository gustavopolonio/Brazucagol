import { type ClubKit } from "@/utils/clubKit";

/**
 * Home kits, by the name of the club in `brazilianClubs.ts`. Without sponsors nor brands: only the colors and the
 * pattern of the cloth. The trademark notice of that file is valid here too.
 */
export interface ClubKitData {
  /** Of the real kit */
  season: string;
  /** Where the kit was checked */
  sources: string[];
  /** What was checked in real pictures, and what was simplified for the avatar */
  notes: string;
  kit: ClubKit;
}

export const clubKits: Partial<Record<string, ClubKitData>> = {
  "São Paulo": {
    season: "2026",
    sources: ["https://commons.wikimedia.org/wiki/File:Kit_body_spfc26h.png"],
    notes:
      "Collar in one color (it is red and black). The back is plain, so that the number can be read.",
    kit: {
      shirt: {
        pattern: {
          type: "chestBands",
          color: "#ffffff",
          bands: [
            { color: "#ff0000", width: 50 },
            { color: "#ffffff", width: 18 },
            { color: "#000000", width: 50 },
          ],
          top: 0.29,
          height: 0.2,
        },
        backColor: "#ffffff",
        sleeveColor: "#ffffff",
        cuffColor: "#ffffff",
        collarColor: "#ff0000",
        sideColor: "#ff0000",
        numberColor: "#000000",
        crestPosition: "center",
      },
      shorts: {
        pattern: { type: "solid", color: "#ffffff" },
        hemColor: "#ffffff",
        sideColor: "#ffffff",
        numberColor: "#000000",
      },
      socks: { color: "#ffffff", bandColor: "#ffffff" },
    },
  },
};
