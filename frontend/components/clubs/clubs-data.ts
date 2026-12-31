import type { ClubMemberRow, ClubSeason, ClubSummary } from "@/components/clubs/club-view";
import { toClubResults } from "@/components/clubs/club-view";
import { rankingPlayers } from "@/components/ranking/ranking-data";
import { getLevelForGoals } from "@/components/ranking/ranking-level-utils";
import {
  buildRoundsTimeline,
  cupClubs,
  getCurrentRoundStart,
  getMockClubId,
  type ClubDefinition,
} from "@/components/rounds/rounds-data";
import type { ClubCupSquad, ClubItem } from "@/lib/clubs-api";
import type { Cup } from "@/lib/competitions-api";
import type { ClubRole } from "@/lib/transfer-api";

/** The club of the player of the mock data. */
const PLAYER_CLUB_ID = getMockClubId("PAL");

const MEMBERS_COUNT = 34;

const memberRoles: ClubRole[] = ["president", "vice_president", "director", "director", "captain", "captain"];

const mockClubs: ClubDefinition[] = [
  ...cupClubs,
  {
    id: getMockClubId("RBB"),
    imageUrl: "https://escudosfc.com.br/images/bragantino.png",
    name: "Bragantino",
    primaryColor: "#dc2626",
    secondaryColor: "#ffffff",
    shortName: "RBB",
  },
  {
    id: getMockClubId("CHA"),
    imageUrl: "https://escudosfc.com.br/images/chapeco.png",
    name: "Chapecoense",
    primaryColor: "#166534",
    secondaryColor: "#ffffff",
    shortName: "CHA",
  },
];

export function getMockClub(clubId: string): ClubSummary | null {
  const club = mockClubs.find((mockClub) => mockClub.id === clubId);

  return (
    club && {
      colors: [club.primaryColor, club.secondaryColor],
      division: { name: "Série A", number: 1 },
      id: club.id,
      imageUrl: club.imageUrl,
      membersCount: MEMBERS_COUNT,
      name: club.name,
      region: "Brasil",
      resources: clubId === PLAYER_CLUB_ID ? { coins: 42_800, vipsCount: 12 } : null,
      shortName: club.shortName,
      stadium: `Estádio do ${club.name}`,
    }
  ) ?? null;
}

export const mockClubMembers: ClubMemberRow[] = rankingPlayers
  .slice(0, MEMBERS_COUNT)
  .map(({ playerName, totalGoals }, playerIndex) => ({
    id: playerName,
    levelNumber: getLevelForGoals(totalGoals).levelNumber,
    name: playerName,
    role: memberRoles[playerIndex] ?? "player",
  }));

export function getMockClubSeason(clubId: string, referenceDate: Date): ClubSeason {
  const rounds = buildRoundsTimeline(getCurrentRoundStart(referenceDate), referenceDate);

  return {
    results: toClubResults(rounds.flatMap((round) => round.matches), clubId),
    seasonName: "2026/2027",
    standing: { defeats: 4, divisionName: "Série A", draws: 5, points: 38, position: 3, wins: 11 },
  };
}

export const mockClubItems: ClubItem[] = [
  { durationSeconds: 7 * 24 * 60 * 60, id: "vip-7", name: "VIP 7 dias", quantity: 12, type: "vip" },
  { durationSeconds: null, id: "transfer-pass", name: "Passe de Transferência", quantity: 3, type: "transfer_pass" },
];

export const mockCups: Cup[] = [
  { id: "copa-brazuca", name: "Copa Brazuca", usesSquads: true },
  { id: "copa-do-brasil", name: "Copa do Brasil", usesSquads: false },
];

export const mockClubCupSquad: ClubCupSquad = {
  maxPlayers: 11,
  players: mockClubMembers.slice(0, 9).map(({ id, name }) => ({ id, name })),
};
