// The achievement list lives only here. It is copied to the `achievements` table when the API or the
// workers start, or with `pnpm seed:achievements`.
//
// - Renaming, re-describing or changing a threshold: edit the entry. Players keep what they already
//   unlocked. Run `pnpm backfill-achievements --silent` to give it to players who already qualify.
// - Never change the `code` of a released achievement: it identifies what players unlocked.

export type AchievementRankRuleType = "hour_rank" | "round_rank" | "season_rank";

export type AchievementRule =
  // Unlocked when the player reaches `threshold` goals or level `threshold`.
  | { type: "total_goals" | "level"; threshold: number }
  // Unlocked when the player is rewarded at `threshold` or better in that leaderboard. Only rewarded
  // positions count (hour: top 3, round and season: top 10).
  | { type: AchievementRankRuleType; threshold: number }
  // Unlocked by the code that handles the action, with unlockAchievement.
  | { type: "event" };

interface AchievementDefinition<Code extends string = string> {
  code: Code;
  name: string;
  description: string;
  iconKey: string;
  rule: AchievementRule;
}

const achievementList = [
  /* Total goals */
  {
    code: "first_goal",
    name: "Primeiro gol",
    description: "Marque seu primeiro gol.",
    iconKey: "first_goal",
    rule: { type: "total_goals", threshold: 1 },
  },
  {
    code: "goals_100",
    name: "Artilheiro",
    description: "Marque 100 gols.",
    iconKey: "goals_100",
    rule: { type: "total_goals", threshold: 100 },
  },
  {
    code: "goals_1000",
    name: "Milésimo gol",
    description: "Marque 1.000 gols.",
    iconKey: "goals_1000",
    rule: { type: "total_goals", threshold: 1000 },
  },
  {
    code: "goals_10000",
    name: "Craque histórico",
    description: "Marque 10.000 gols.",
    iconKey: "goals_10000",
    rule: { type: "total_goals", threshold: 10000 },
  },
  {
    code: "goals_100000",
    name: "Lenda do futebol",
    description: "Marque 100.000 gols.",
    iconKey: "goals_100000",
    rule: { type: "total_goals", threshold: 100000 },
  },

  /* Levels */
  {
    code: "level_10",
    name: "Nível 10",
    description: "Alcance o nível 10.",
    iconKey: "level_10",
    rule: { type: "level", threshold: 10 },
  },
  {
    code: "level_25",
    name: "Nível 25",
    description: "Alcance o nível 25.",
    iconKey: "level_25",
    rule: { type: "level", threshold: 25 },
  },
  {
    code: "level_50",
    name: "Nível 50",
    description: "Alcance o nível 50.",
    iconKey: "level_50",
    rule: { type: "level", threshold: 50 },
  },

  /* Actions */
  {
    code: "first_vip_activated",
    name: "Primeiro VIP",
    description: "Ative um VIP pela primeira vez.",
    iconKey: "first_vip_activated",
    rule: { type: "event" },
  },
  {
    code: "first_purchase",
    name: "Primeira compra",
    description: "Compre um item na loja pela primeira vez.",
    iconKey: "first_purchase",
    rule: { type: "event" },
  },
  {
    code: "joined_club",
    name: "Vestiu a camisa",
    description: "Entre em um clube.",
    iconKey: "joined_club",
    rule: { type: "event" },
  },
  {
    code: "first_transfer",
    name: "Novos ares",
    description: "Troque de clube pela primeira vez.",
    iconKey: "first_transfer",
    rule: { type: "event" },
  },
  {
    code: "became_president",
    name: "Presidente",
    description: "Assuma a presidência de um clube.",
    iconKey: "became_president",
    rule: { type: "event" },
  },

  /* Rankings */
  {
    code: "hour_top_3",
    name: "Destaque da hora",
    description: "Termine uma hora entre os 3 maiores artilheiros.",
    iconKey: "hour_top_3",
    rule: { type: "hour_rank", threshold: 3 },
  },
  {
    code: "round_top_3",
    name: "Pódio da rodada",
    description: "Termine uma rodada entre os 3 maiores artilheiros.",
    iconKey: "round_top_3",
    rule: { type: "round_rank", threshold: 3 },
  },
  {
    code: "season_top_10",
    name: "Elite da temporada",
    description: "Termine uma temporada entre os 10 maiores artilheiros.",
    iconKey: "season_top_10",
    rule: { type: "season_rank", threshold: 10 },
  },
  {
    code: "season_record_holder",
    name: "Recordista da temporada",
    description: "Termine uma temporada como dono de um recorde de gols.",
    iconKey: "season_record_holder",
    rule: { type: "event" },
  },
] as const satisfies readonly AchievementDefinition[];

export type AchievementCode = (typeof achievementList)[number]["code"];

export const ACHIEVEMENTS: readonly AchievementDefinition<AchievementCode>[] = achievementList;
