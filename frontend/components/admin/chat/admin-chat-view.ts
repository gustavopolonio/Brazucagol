import type { ActiveChatMute, AdminChatMessage } from "@/lib/admin-chat-api";

import { brasiliaTimeLabel, formatBrasiliaDateTime } from "../../../lib/brasiliaTime.ts";

const MINUTE_MILLISECONDS = 60_000;
const HOUR_MILLISECONDS = 60 * MINUTE_MILLISECONDS;
const DAY_MILLISECONDS = 24 * HOUR_MILLISECONDS;

const CONTROL_CHARACTERS_PATTERN = /\p{Cc}+/gu;

export const MUTE_DURATIONS = [
  { label: "10 minutos", milliseconds: 10 * MINUTE_MILLISECONDS, value: "10-minutes" },
  { label: "1 hora", milliseconds: HOUR_MILLISECONDS, value: "1-hour" },
  { label: "24 horas", milliseconds: DAY_MILLISECONDS, value: "24-hours" },
  { label: "7 dias", milliseconds: 7 * DAY_MILLISECONDS, value: "7-days" },
  { label: "30 dias", milliseconds: 30 * DAY_MILLISECONDS, value: "30-days" },
  { label: "1 ano", milliseconds: 365 * DAY_MILLISECONDS, value: "1-year" },
] as const;

export type MuteDuration = (typeof MUTE_DURATIONS)[number];

export type ModeratedPlayer = { id: string; name: string };

/** What was typed, without what the server refuses in a search and in a reason, such as a tab that was pasted. */
export function toSingleLineText(text: string): string {
  return text.replace(CONTROL_CHARACTERS_PATTERN, " ").trim();
}

/** `mutedUntil` is what the server kept, or `null` when it did not say it. */
export function getMutedText({ name }: ModeratedPlayer, mutedUntil: Date | null): string {
  const untilText = mutedUntil ? ` até ${formatBrasiliaDateTime(mutedUntil)} ${brasiliaTimeLabel}` : "";

  return `Pronto: ${name} não pode escrever no chat${untilText}.`;
}

export function getUnmutedText({ name }: ModeratedPlayer): string {
  return `Pronto: ${name} pode escrever no chat.`;
}

export function getMuteTexts({ chatMutedBy, chatMutedUntil, chatMuteReason }: ActiveChatMute) {
  return {
    mutedByText: chatMutedBy ? `Silenciado por ${chatMutedBy.name}` : "Sem registro de quem silenciou",
    reasonText: chatMuteReason ? `Motivo: ${chatMuteReason}` : "Sem motivo registrado",
    untilText: `Até ${formatBrasiliaDateTime(new Date(chatMutedUntil))} ${brasiliaTimeLabel}`,
  };
}

/** When the message was sent, in Brasília time, and the club of the chat. */
export function getMessageDetailsText({ club, createdAt }: AdminChatMessage): string {
  const sentAtText = formatBrasiliaDateTime(new Date(createdAt));

  return club ? `${sentAtText} · Chat do ${club.name}` : sentAtText;
}
