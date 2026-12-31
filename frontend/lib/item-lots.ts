import {
  brasiliaTimeLabel,
  formatBrasiliaDate,
  formatBrasiliaTime,
  getBrasiliaDateParts,
} from "./brasiliaTime.ts";
import { isDateText, type Unverified } from "./game-data-api.ts";

export const EXPIRY_TYPES = ["never", "fixed_date", "end_of_next_season"] as const;
const DAY_MILLISECONDS = 24 * 60 * 60 * 1000;

/** Items of one kind that expire together, in the inventories and in the notifications. */
export type ItemLot = {
  /** In ISO 8601. With "end_of_next_season", `null` while the next season has no dates. */
  expiresAt: string | null;
  expiryType: (typeof EXPIRY_TYPES)[number];
  quantity: number;
};

export function isItemLot(value: unknown): value is ItemLot {
  const lot = value as Unverified<ItemLot>;

  return (
    Number.isInteger(lot?.quantity) &&
    EXPIRY_TYPES.some((expiryType) => expiryType === lot?.expiryType) &&
    (isDateText(lot?.expiresAt) || (lot?.expiresAt === null && lot.expiryType !== "fixed_date"))
  );
}

/** Midnights between the two dates in Brasília, so an item that expires tomorrow never says that it has 2 days. */
function countBrasiliaDays(fromDate: Date, toDate: Date): number {
  const [fromDay, toDay] = [fromDate, toDate].map((date) => {
    const { day, month, year } = getBrasiliaDateParts(date);

    return Date.UTC(year, month - 1, day);
  });

  return (toDay - fromDay) / DAY_MILLISECONDS;
}

/**
 * `isExpired` is what the server says, and only it makes a lot expired, because the clock of this device can be wrong.
 * A date in the past that the server did not confirm yet is shown as it is, without saying if the lot expired.
 */
export function getLotExpiryText(
  { expiresAt, expiryType }: ItemLot,
  { currentDate, isExpired = false }: { currentDate: Date; isExpired?: boolean },
): string {
  if (expiresAt === null) {
    return expiryType === "end_of_next_season" ? "vence no fim da próxima temporada" : "não expira";
  }

  const expirationDate = new Date(expiresAt);
  // With a date, the season of the expiry can already be the current one, and not the next.
  const seasonText = expiryType === "end_of_next_season" ? ", no fim da temporada" : "";

  if (isExpired) {
    return `venceu em ${formatBrasiliaDate(expirationDate)}${seasonText}`;
  }

  if (expirationDate <= currentDate) {
    return `vencimento: ${formatBrasiliaDate(expirationDate)} às ${formatBrasiliaTime(expirationDate)} ${brasiliaTimeLabel}${seasonText} (confirmando...)`;
  }

  const daysCount = countBrasiliaDays(currentDate, expirationDate);

  if (daysCount > 1) {
    return `vence em ${daysCount} dias (${formatBrasiliaDate(expirationDate)})${seasonText}`;
  }

  const dayText = daysCount === 1 ? "amanhã" : "hoje";

  return `vence ${dayText} às ${formatBrasiliaTime(expirationDate)} ${brasiliaTimeLabel}${seasonText}`;
}
