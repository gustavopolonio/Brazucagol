import type { ClubChoice } from "@/components/create-player/create-player-view";
import { availableTransferClubs } from "@/components/switch-club/switch-club-data";
import type { ClubDetails } from "@/lib/create-player-api";

const mockClubFacts: Record<string, Pick<ClubChoice, "colors" | "region"> | undefined> = {
  "atletico-mg": { colors: ["#000000", "#ffffff"], region: "MG" },
  "sao-paulo": { colors: ["#fe0000", "#000000"], region: "SP" },
  bahia: { colors: ["#006cb5", "#ed3237"], region: "BA" },
  botafogo: { colors: ["#000000", "#ffffff"], region: "RJ" },
  bragantino: { colors: ["#ffffff", "#d2003c"], region: "SP" },
  chapecoense: { colors: ["#00913c", "#ffffff"], region: "SC" },
  corinthians: { colors: ["#000000", "#ffffff"], region: "SP" },
  cruzeiro: { colors: ["#2f529e", "#ffffff"], region: "MG" },
  flamengo: { colors: ["#c52613", "#000000"], region: "RJ" },
  fluminense: { colors: ["#870a28", "#00613c"], region: "RJ" },
  internacional: { colors: ["#e5050f", "#ffffff"], region: "RS" },
  palmeiras: { colors: ["#006437", "#ffffff"], region: "SP" },
  santos: { colors: ["#ffffff", "#000000"], region: "SP" },
};

export const mockClubChoices: ClubChoice[] = availableTransferClubs.map((club) => ({
  ...club,
  colors: mockClubFacts[club.id]?.colors ?? [],
  divisionName: "Série A",
  region: mockClubFacts[club.id]?.region ?? null,
  stadium: null,
}));

export const mockClubDetails: ClubDetails = { membersCount: 18, president: { name: "Canhotinha10" } };
