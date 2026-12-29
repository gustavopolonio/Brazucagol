import type { ApiClub, ClubRole, ListedClub, TransferPlayer } from "@/lib/transfer-api";

import { getImageUrl } from "../../lib/image-url.ts";

export type ClubOption = {
  description?: string;
  id: string;
  imageUrl?: string;
  name: string;
  /** Only in the mock data: the clubs of the API have no short name. */
  shortName?: string;
};

export type SwitchClubData = {
  clubs: ClubOption[];
  /** `null` when the player has no club. */
  currentClub: ClubOption | null;
  currentClubRole: ClubRole | null;
  /** The club of a transfer that waits for the end of the current round. */
  nextClubName: string | null;
  transferPassesCount: number;
};

export const CLUB_ROLE_LABELS: Record<ClubRole, string> = {
  captain: "Capitão",
  director: "Diretor",
  player: "Jogador",
  president: "Presidente",
  vice_president: "Vice-presidente",
};

export function toClubOption({ id, logoUrl, name }: ApiClub): ClubOption {
  return { id, imageUrl: getImageUrl(logoUrl), name };
}

export function toSwitchClubData(player: TransferPlayer, clubs: ListedClub[]): SwitchClubData {
  return {
    clubs: clubs.map((club) => ({ ...toClubOption(club), description: club.region ?? undefined })),
    currentClub: player.club && toClubOption(player.club),
    currentClubRole: player.club?.role ?? null,
    nextClubName: player.nextClub?.name ?? null,
    transferPassesCount: player.transferPassesCount,
  };
}

/** Why the player cannot switch club now, or `null`. */
export function getSwitchClubBlockText({
  currentClub,
  nextClubName,
}: Pick<SwitchClubData, "currentClub" | "nextClubName">): string | null {
  if (!currentClub) {
    return "Você precisa estar em um clube para trocar de time.";
  }

  return nextClubName && `Transferência marcada: seu clube passa a ser ${nextClubName} quando a rodada atual terminar.`;
}

/** The server gives the role of a common player to who arrives in a club. */
export function getRoleLossText(clubRole: ClubRole | null): string | null {
  return clubRole && clubRole !== "player"
    ? `Você vai perder o cargo de ${CLUB_ROLE_LABELS[clubRole].toLowerCase()} no clube atual.`
    : null;
}
