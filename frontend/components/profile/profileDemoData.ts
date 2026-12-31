import { Flame } from "lucide-react";

import type { PlayerProfileData } from "@/components/profile/profileTypes";
import { dateFormatter, numberFormatter } from "@/components/profile/profileUtils";
import { getMockClubId } from "@/components/rounds/rounds-data";

export const demoPlayerProfileData: PlayerProfileData = {
  playerName: "Boexatinha",
  clubId: getMockClubId("PAL"),
  clubName: "Palmeiras",
  clubShortName: "PAL",
  clubImageUrl:
    "https://upload.wikimedia.org/wikipedia/commons/thumb/6/60/SE_Palmeiras_2025_crest.png/250px-SE_Palmeiras_2025_crest.png",
  clubRoleLabel: "diretor",
  isCaptain: true,
  isClubRepresentative: true,
  bio: "Camisa 10, cobrador oficial e colecionador de golaços no velho estilo brazuca.",
  avatarUrl: "/images/profile/player-avatar-placeholder-v3.png",
  level: {
    icon: Flame,
    name: "Special Dark",
    number: 39,
  },
  overallTopRank: 1,
  currentGoals: 1981,
  nextLevelGoalsRequired: 2389,
  kickSummaryStats: [
    { label: "Gols", value: numberFormatter.format(1284) },
    { label: "Temporada", value: numberFormatter.format(182) },
    { label: "Rodada", value: numberFormatter.format(26) },
    { label: "Hora", value: numberFormatter.format(7) },
    { label: "Estreia", value: dateFormatter.format(new Date("2025-08-18T12:00:00Z")) },
  ],
  conversionMetrics: [
    { label: "Pênalti", convertedGoals: 34, totalTries: 41 },
    { label: "Falta", convertedGoals: 22, totalTries: 31 },
    { label: "Tiki-taka", convertedGoals: 58, totalTries: 74 },
  ],
  honors: {
    individualSeasonTopFinishes: [
      { placement: 2, seasonLabel: "3ª temporada" },
      { placement: 10, seasonLabel: "1ª temporada" },
    ],
    clubTitles: [
      { color: "#d4a017", competitionName: "Liga Brazucagol", titlesCount: 2 },
      { color: "#1f9d55", competitionName: "Copa do Brasil", titlesCount: 1 },
      { color: "#2563eb", competitionName: "Copa Brazuca", titlesCount: 3 },
    ],
    rankingHistory: {
      topHora: [
        { placement: 1, totalTimes: 12 },
        { placement: 2, totalTimes: 9 },
        { placement: 3, totalTimes: 7 },
        { placement: 4, totalTimes: 6 },
        { placement: 5, totalTimes: 5 },
        { placement: 6, totalTimes: 4 },
        { placement: 7, totalTimes: 4 },
        { placement: 8, totalTimes: 3 },
        { placement: 9, totalTimes: 2 },
        { placement: 10, totalTimes: 2 },
      ],
      topRodada: [
        { placement: 1, totalTimes: 5 },
        { placement: 2, totalTimes: 4 },
        { placement: 3, totalTimes: 4 },
        { placement: 4, totalTimes: 3 },
        { placement: 5, totalTimes: 3 },
        { placement: 6, totalTimes: 2 },
        { placement: 7, totalTimes: 2 },
        { placement: 8, totalTimes: 2 },
        { placement: 9, totalTimes: 1 },
        { placement: 10, totalTimes: 1 },
      ],
      topTemporada: [
        { placement: 1, totalTimes: 1 },
        { placement: 2, totalTimes: 1 },
        { placement: 3, totalTimes: 0 },
        { placement: 4, totalTimes: 0 },
        { placement: 5, totalTimes: 0 },
        { placement: 6, totalTimes: 0 },
        { placement: 7, totalTimes: 0 },
        { placement: 8, totalTimes: 0 },
        { placement: 9, totalTimes: 0 },
        { placement: 10, totalTimes: 1 },
      ],
    },
    transferHistory: [
      {
        movedAt: "18/04/2026 21:40",
        previousClub: {
          id: getMockClubId("CRU"),
          imageUrl: "https://escudosfc.com.br/images/cruzeiro.png",
          name: "Cruzeiro",
          shortName: "CRU",
        },
        arrivedClub: {
          id: getMockClubId("PAL"),
          imageUrl:
            "https://upload.wikimedia.org/wikipedia/commons/thumb/6/60/SE_Palmeiras_2025_crest.png/250px-SE_Palmeiras_2025_crest.png",
          name: "Palmeiras",
          shortName: "PAL",
        },
      },
      {
        movedAt: "09/03/2026 18:15",
        previousClub: {
          id: getMockClubId("FLU"),
          imageUrl: "https://escudosfc.com.br/images/fluminense.png",
          name: "Fluminense",
          shortName: "FLU",
        },
        arrivedClub: {
          id: getMockClubId("CRU"),
          imageUrl: "https://escudosfc.com.br/images/cruzeiro.png",
          name: "Cruzeiro",
          shortName: "CRU",
        },
      },
      {
        movedAt: "27/01/2026 22:05",
        previousClub: {
          id: getMockClubId("BAH"),
          imageUrl: "https://escudosfc.com.br/images/bahia.png",
          name: "Bahia",
          shortName: "BAH",
        },
        arrivedClub: {
          id: getMockClubId("FLU"),
          imageUrl: "https://escudosfc.com.br/images/fluminense.png",
          name: "Fluminense",
          shortName: "FLU",
        },
      },
    ],
  },
};
