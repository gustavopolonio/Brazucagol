import { type ClubPrize } from "@/config/clubPrizes";

export type CupPlacementPrize = Omit<ClubPrize, "vipDurationSeconds">;

// Stored with each cup (competitions.cup_rules)
export type CupRules = {
  // By placement: champion, finalist and winner of the third-place match. A placement without a prize
  // is not in the list.
  prizes: CupPlacementPrize[];
  // Only the goals of the players picked by the club add to its score (see services/cup/squad.ts)
  usesSquads: boolean;
};

export const COPA_DO_BRASIL_NAME = "Copa do Brasil";
export const COPA_BRAZUCA_NAME = "Copa Brazuca";

// The cups that the season rollover creates. A new cup with one of these names always has these rules.
export const STANDARD_CUP_RULES: ReadonlyMap<string, CupRules> = new Map([
  [
    COPA_DO_BRASIL_NAME,
    {
      prizes: [
        { vipQuantity: 35, coins: 120000 },
        { vipQuantity: 25, coins: 90000 },
        { vipQuantity: 20, coins: 60000 },
      ],
      usesSquads: false,
    },
  ],
  [
    COPA_BRAZUCA_NAME,
    {
      prizes: [
        { vipQuantity: 50, coins: 150000 },
        { vipQuantity: 35, coins: 90000 },
        { vipQuantity: 25, coins: 60000 },
      ],
      usesSquads: true,
    },
  ],
]);

const RULES_OF_OTHER_OLD_CUPS: CupRules = { prizes: [], usesSquads: false };

interface GetCupRulesProps {
  cupName: string;
  cupRules: CupRules | null;
}

// Cups created before the rules were stored have none until `pnpm backfill-cup-rules` runs. Theirs came
// from the name, so a cup that is played meanwhile keeps its prizes and squads.
export function getCupRules({ cupName, cupRules }: GetCupRulesProps): CupRules {
  return cupRules ?? STANDARD_CUP_RULES.get(cupName) ?? RULES_OF_OTHER_OLD_CUPS;
}
