import { brasiliaTimeLabel, formatBrasiliaDateTime } from "../../../lib/brasiliaTime.ts";

const MINUTE_MILLISECONDS = 60_000;
const HOUR_MILLISECONDS = 60 * MINUTE_MILLISECONDS;
const DAY_MILLISECONDS = 24 * HOUR_MILLISECONDS;

const ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const MUTE_DURATIONS = [
  { label: "10 minutos", milliseconds: 10 * MINUTE_MILLISECONDS, value: "10-minutes" },
  { label: "1 hora", milliseconds: HOUR_MILLISECONDS, value: "1-hour" },
  { label: "24 horas", milliseconds: DAY_MILLISECONDS, value: "24-hours" },
  { label: "7 dias", milliseconds: 7 * DAY_MILLISECONDS, value: "7-days" },
  { label: "30 dias", milliseconds: 30 * DAY_MILLISECONDS, value: "30-days" },
  { label: "1 ano", milliseconds: 365 * DAY_MILLISECONDS, value: "1-year" },
] as const;

export type MuteDuration = (typeof MUTE_DURATIONS)[number];

/** Who is muted. The name is known only when the player was chosen in a club. */
export type ModeratedPlayer = { id: string; name: string | null };

/** The id of a player or of a message, or `null` when the text cannot be one. */
export function parseId(text: string): string | null {
  const id = text.trim();

  return ID_PATTERN.test(id) ? id.toLowerCase() : null;
}

export function getPlayerLabel({ id, name }: ModeratedPlayer): string {
  return name ?? `o jogador ${id}`;
}

/** `mutedUntil` is what the server kept, or `null` when it did not say it. */
export function getMutedText(player: ModeratedPlayer, mutedUntil: Date | null): string {
  const untilText = mutedUntil ? ` até ${formatBrasiliaDateTime(mutedUntil)} ${brasiliaTimeLabel}` : "";

  return `Pronto: ${getPlayerLabel(player)} não pode escrever no chat${untilText}.`;
}

export function getUnmutedText(player: ModeratedPlayer): string {
  return `Pronto: ${getPlayerLabel(player)} pode escrever no chat.`;
}
