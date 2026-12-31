import type { PlayerProfile } from "@/lib/player-profile-api";

import { brasiliaTimeLabel, formatBrasiliaDateTime } from "../../lib/brasiliaTime.ts";
import { getImageUrl } from "../../lib/image-url.ts";
import { isColor } from "../clubs/club-view.ts";

export type HeaderSummary = {
  goalsText: string;
  levelIconImageUrl?: string;
  levelText: string;
  progressPercent: number;
  stats: { label: string; value: string }[];
};

type HeaderValues = {
  coins: number | null;
  playerLevel: number | null;
  profile: PlayerProfile | null;
  totalGoals: number | null;
};

/** What `playerProfileStore` knows about the active VIP. */
export type ActiveVipState = {
  /** `null` when the last request did not fail. */
  failure: object | null;
  /** `null` until it is loaded. */
  profile: Pick<PlayerProfile, "isVipActive" | "vipExpiresAt"> | null;
};

const UNKNOWN_TEXT = "–";

function formatNumber(value: number | null | undefined): string {
  return value?.toLocaleString("pt-BR") ?? UNKNOWN_TEXT;
}

/** `null` is a value that the server did not send yet. */
export function toHeaderSummary({ coins, playerLevel, profile, totalGoals }: HeaderValues): HeaderSummary {
  // After a new level the profile takes a moment to arrive, and still has the previous one.
  const level = profile?.level.id === playerLevel ? profile?.level : undefined;
  const nextLevelGoals = level?.nextLevelRequiredTotalGoals;
  const isLastLevel = nextLevelGoals === null;

  return {
    goalsText: nextLevelGoals
      ? `${formatNumber(totalGoals)}/${formatNumber(nextLevelGoals)}`
      : `${formatNumber(totalGoals)} gols`,
    levelIconImageUrl: getImageUrl(level?.iconUrl ?? null),
    levelText: level?.name ? `${level.name} - ${level.id}` : `Nível ${formatNumber(playerLevel)}`,
    progressPercent: isLastLevel ? 100 : getPercent(totalGoals, nextLevelGoals),
    stats: [
      { label: "Gols", value: formatNumber(totalGoals) },
      { label: "Temporada", value: formatNumber(profile?.seasonGoals) },
      { label: "Moedas", value: formatNumber(coins) },
    ],
  };
}

function getPercent(value: number | null, total: number | undefined): number {
  return value !== null && total ? Math.min(100, (value / total) * 100) : 0;
}

/** The main color of the club, or the color of the text around the shirt when there is none to show. */
export function getShirtColor(profile: Pick<PlayerProfile, "club"> | null): string {
  const primaryColor = profile?.club?.primaryColor;

  return primaryColor && isColor(primaryColor) ? primaryColor : "currentColor";
}

/** The server says if the VIP is active, because the clock of this device can be wrong. */
export function getVipText({ failure, profile }: ActiveVipState): string {
  if (!profile) {
    return failure ? "VIP indisponível" : "Carregando VIP...";
  }

  return profile.isVipActive && profile.vipExpiresAt
    ? `VIP até ${formatBrasiliaDateTime(profile.vipExpiresAt)} ${brasiliaTimeLabel}`
    : "Sem VIP ativo";
}
