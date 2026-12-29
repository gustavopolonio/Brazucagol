import type { PlayerAchievement } from "@/lib/achievements-api";

export const achievements: PlayerAchievement[] = [
  {
    code: "first_goal",
    description: "Marque seu primeiro gol.",
    iconKey: "first_goal",
    isUnlocked: true,
    name: "Primeiro gol",
    unlockedAt: "2026-04-10T20:15:00-03:00",
  },
  {
    code: "goals_100",
    description: "Marque 100 gols.",
    iconKey: "goals_100",
    isUnlocked: true,
    name: "Artilheiro",
    unlockedAt: "2026-04-18T21:40:00-03:00",
  },
  {
    code: "goals_1000",
    description: "Marque 1.000 gols.",
    iconKey: "goals_1000",
    isUnlocked: false,
    name: "Milésimo gol",
    unlockedAt: null,
  },
  {
    code: "level_10",
    description: "Alcance o nível 10.",
    iconKey: "level_10",
    isUnlocked: false,
    name: "Nível 10",
    unlockedAt: null,
  },
  {
    code: "joined_club",
    description: "Entre em um clube.",
    iconKey: "joined_club",
    isUnlocked: true,
    name: "Vestiu a camisa",
    unlockedAt: "2026-04-10T19:55:00-03:00",
  },
  {
    code: "round_top_3",
    description: "Termine uma rodada entre os 3 maiores artilheiros.",
    iconKey: "round_top_3",
    isUnlocked: false,
    name: "Pódio da rodada",
    unlockedAt: null,
  },
];
