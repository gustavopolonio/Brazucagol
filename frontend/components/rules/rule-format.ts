import type { Prize, VipExpiry } from "@/lib/game-rules-api";

const MINUTE_SECONDS = 60;
const HOUR_SECONDS = 60 * MINUTE_SECONDS;
const DAY_SECONDS = 24 * HOUR_SECONDS;

const numberFormatter = new Intl.NumberFormat("pt-BR");
const listFormatter = new Intl.ListFormat("pt-BR", { type: "conjunction" });

export function formatCount(count: number, singularLabel: string, pluralLabel: string): string {
  return `${numberFormatter.format(count)} ${count === 1 ? singularLabel : pluralLabel}`;
}

/** Such as "Série A, Série B e Série C". */
export function formatList(texts: string[]): string {
  return listFormatter.format(texts);
}

function splitDuration(seconds: number) {
  return {
    days: Math.floor(seconds / DAY_SECONDS),
    hours: Math.floor((seconds % DAY_SECONDS) / HOUR_SECONDS),
    minutes: Math.floor((seconds % HOUR_SECONDS) / MINUTE_SECONDS),
    remainingSeconds: seconds % MINUTE_SECONDS,
  };
}

/** For a sentence, such as "10 minutos" or "1 dia e 12 horas". */
export function formatDuration(seconds: number): string {
  const { days, hours, minutes, remainingSeconds } = splitDuration(seconds);
  const parts = [
    days > 0 && formatCount(days, "dia", "dias"),
    hours > 0 && formatCount(hours, "hora", "horas"),
    minutes > 0 && formatCount(minutes, "minuto", "minutos"),
    remainingSeconds > 0 && formatCount(remainingSeconds, "segundo", "segundos"),
  ].filter((part) => part !== false);

  return parts.length > 0 ? formatList(parts) : "0 segundos";
}

/** For a table, such as "1 dia", "12h" or "30min". */
export function formatShortDuration(seconds: number): string {
  const { days, hours, minutes, remainingSeconds } = splitDuration(seconds);
  const parts = [
    days > 0 && formatCount(days, "dia", "dias"),
    hours > 0 && `${hours}h`,
    minutes > 0 && `${minutes}min`,
    remainingSeconds > 0 && `${remainingSeconds}s`,
  ].filter((part) => part !== false);

  return parts.length > 0 ? parts.join(" ") : "0s";
}

/** `null` when the prize has no coins. */
export function formatCoins({ coins }: Pick<Prize, "coins">): string | null {
  return coins > 0 ? formatCount(coins, "moeda", "moedas") : null;
}

/** Such as "3 VIPs de 1 dia". `null` when the prize has no VIP. */
export function formatVips({ vipDurationSeconds, vipQuantity }: Prize): string | null {
  return vipQuantity > 0 ? `${formatCount(vipQuantity, "VIP", "VIPs")} de ${formatShortDuration(vipDurationSeconds)}` : null;
}

export function formatPrize(prize: Prize): string {
  const parts = [formatCoins(prize), formatVips(prize)].filter((part) => part !== null);

  return parts.length > 0 ? formatList(parts) : "nenhum prêmio";
}

/** What completes "Os VIPs ...". */
export function formatVipExpiry({ expiryType, lifetimeSeconds }: VipExpiry): string {
  switch (expiryType) {
  case "never":
    return "não vencem";

  case "end_of_next_season":
    return "vencem no fim da temporada seguinte à do prêmio";

  case "fixed_date":
    return `vencem ${formatDuration(lifetimeSeconds ?? 0)} depois de recebidos`;
  }
}
