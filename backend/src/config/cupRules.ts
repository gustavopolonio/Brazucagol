import { type ClubPrize } from "@/config/clubPrizes";

export type CupPlacementPrize = Omit<ClubPrize, "vipDurationSeconds">;

// Stored with each cup (competitions.cup_rules)
export type CupRules = {
  // By placement: champion, finalist and winner of the third-place match. A placement without a prize
  // is not in the list.
  prizes: CupPlacementPrize[];
  // Only the goals of the players picked by the club add to its score (see services/cup/squad.ts)
  usesSquads: boolean;
  // The season rollover creates the cup again in the next season, with the same name and rules
  repeatInNextSeason: boolean;
};

// Cups saved before repeatInNextSeason existed do not have it (see getCupRules)
export type StoredCupRules = Omit<CupRules, "repeatInNextSeason"> &
  Partial<Pick<CupRules, "repeatInNextSeason">>;

export const COPA_DO_BRASIL_NAME = "Copa do Brasil";
export const COPA_BRAZUCA_NAME = "Copa Brazuca";

// A new cup with one of these names always starts with these rules. The admin can edit them later.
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
      repeatInNextSeason: true,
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
      repeatInNextSeason: true,
    },
  ],
]);

// In a cup with squads:
export const MAX_CUP_SQUAD_PLAYERS = 11;

// What happens to the goals of a club with an empty squad, which includes clubs that never picked
// one: false = they do not add to the club score, true = every goal does.
export const EMPTY_SQUAD_ADDS_CLUB_GOALS: boolean = false;

const RULES_OF_OTHER_OLD_CUPS: StoredCupRules = { prizes: [], usesSquads: false };

interface GetCupRulesProps {
  cupName: string;
  cupRules: StoredCupRules | null;
}

// Cups created before the rules were stored have none until `pnpm backfill-cup-rules` runs. Theirs came
// from the name, so a cup that is played meanwhile keeps its prizes and squads. Without a choice of the
// admin, only the standard cups are repeated in the next season.
export function getCupRules({ cupName, cupRules }: GetCupRulesProps): CupRules {
  const rules = cupRules ?? STANDARD_CUP_RULES.get(cupName) ?? RULES_OF_OTHER_OLD_CUPS;

  return {
    ...rules,
    repeatInNextSeason: rules.repeatInNextSeason ?? STANDARD_CUP_RULES.has(cupName),
  };
}
