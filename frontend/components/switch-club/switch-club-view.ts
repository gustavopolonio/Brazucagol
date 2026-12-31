import type { ApiClub, ClubRole, ListedClub, TransferPlayer } from "@/lib/transfer-api";

import { getImageUrl } from "../../lib/image-url.ts";
import { isSoldForCoins, type CoinStoreItem, type StoreCatalogItem } from "../../lib/store-api.ts";
import { getMissingCoinsText } from "../store/store-view.ts";

export type ClubOption = {
  description?: string;
  id: string;
  imageUrl?: string;
  name: string;
  /** Only in the mock data: the clubs of the API have no short name. */
  shortName?: string;
};

/**
 * - `notForSale`: the store does not sell the pass for coins.
 * - `unavailable`: the store or the coins could not be loaded. The player can still use the passes that it has.
 */
export type TransferPassOffer =
  | { coins: number; item: CoinStoreItem; status: "onSale" }
  | { status: "notForSale" }
  | { status: "unavailable" };

export type SwitchClubData = {
  clubs: ClubOption[];
  /** `null` when the player has no club. */
  currentClub: ClubOption | null;
  currentClubRole: ClubRole | null;
  /** The club of a transfer that waits for the end of the current round. */
  nextClubName: string | null;
  transferPassOffer: TransferPassOffer;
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

export function toTransferPassOffer(items: StoreCatalogItem[], coins: number): TransferPassOffer {
  const item = items.filter(isSoldForCoins).find(({ type }) => type === "transfer_pass");

  return item ? { coins, item, status: "onSale" } : { status: "notForSale" };
}

/** Why the player cannot buy a pass now, or `null`. */
export function getTransferPassBlockText(offer: TransferPassOffer): string | null {
  switch (offer.status) {
  case "notForSale":
    return "O passe não está à venda por moedas agora.";

  case "onSale":
    return getMissingCoinsText(offer.item, offer.coins);

  case "unavailable":
    return "Não foi possível carregar o preço do passe.";
  }
}

export function toSwitchClubData(
  player: TransferPlayer,
  clubs: ListedClub[],
  transferPassOffer: TransferPassOffer,
): SwitchClubData {
  return {
    clubs: clubs.map((club) => ({ ...toClubOption(club), description: club.region ?? undefined })),
    currentClub: player.club && toClubOption(player.club),
    currentClubRole: player.club?.role ?? null,
    nextClubName: player.nextClub?.name ?? null,
    transferPassOffer,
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
