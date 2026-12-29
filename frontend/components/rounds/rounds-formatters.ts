import { BRASILIA_TIME_ZONE, brasiliaTimeLabel, formatBrasiliaTime } from "../../lib/brasiliaTime.ts";

export function formatMonthTitle(referenceDate: Date) {
  const formattedMonthTitle = referenceDate.toLocaleDateString("pt-BR", {
    timeZone: BRASILIA_TIME_ZONE,
    month: "long",
    year: "numeric",
  });

  return formattedMonthTitle.charAt(0).toUpperCase() + formattedMonthTitle.slice(1);
}

export function formatDateAndTime(referenceDate: Date) {
  return (
    referenceDate.toLocaleDateString("pt-BR", {
      timeZone: BRASILIA_TIME_ZONE,
      day: "2-digit",
      month: "2-digit",
    }) + ` às ${formatBrasiliaTime(referenceDate)} ${brasiliaTimeLabel}`
  );
}
