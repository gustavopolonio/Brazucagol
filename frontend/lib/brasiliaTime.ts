export const BRASILIA_TIME_ZONE = "America/Sao_Paulo";
export const ROUND_START_HOUR = 19;
export const brasiliaTimeLabel = "(Brasília)";

type BrasiliaDateParts = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
};

const datePartsFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: BRASILIA_TIME_ZONE,
  year: "numeric",
  month: "numeric",
  day: "numeric",
  hour: "numeric",
  minute: "numeric",
  second: "numeric",
  hourCycle: "h23",
});

const timeFormatter = new Intl.DateTimeFormat("pt-BR", {
  timeZone: BRASILIA_TIME_ZONE,
  hour: "2-digit",
  minute: "2-digit",
});

const dateFormatter = new Intl.DateTimeFormat("pt-BR", {
  timeZone: BRASILIA_TIME_ZONE,
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

const dateTimeFormatter = new Intl.DateTimeFormat("pt-BR", {
  timeZone: BRASILIA_TIME_ZONE,
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

const longDateFormatter = new Intl.DateTimeFormat("pt-BR", {
  timeZone: BRASILIA_TIME_ZONE,
  day: "2-digit",
  month: "long",
  year: "numeric",
});

// `month` goes from 1 to 12
export function getBrasiliaDateParts(date: Date): BrasiliaDateParts {
  const dateParts: BrasiliaDateParts = { year: 0, month: 0, day: 0, hour: 0, minute: 0, second: 0 };

  for (const formattedPart of datePartsFormatter.formatToParts(date)) {
    if (formattedPart.type in dateParts) {
      dateParts[formattedPart.type as keyof BrasiliaDateParts] = Number(formattedPart.value);
    }
  }

  return dateParts;
}

// Out of range values roll over like in the Date constructor (day 0 = last day of the previous month)
export function createBrasiliaDate({
  year,
  month,
  day,
  hour,
  minute = 0,
  second = 0,
}: Omit<BrasiliaDateParts, "minute" | "second"> & Partial<BrasiliaDateParts>) {
  const wallClockTimestamp = Date.UTC(year, month - 1, day, hour, minute, second);
  const estimatedTimestamp = wallClockTimestamp - getBrasiliaOffset(wallClockTimestamp);

  // The offset is read again at the estimated instant, in case it changes between the two
  return new Date(wallClockTimestamp - getBrasiliaOffset(estimatedTimestamp));
}

// Keeps the Brasília clock time, even if the offset changes between the two days
export function addBrasiliaDays(date: Date, dayCount: number) {
  const dateParts = getBrasiliaDateParts(date);

  return createBrasiliaDate({ ...dateParts, day: dateParts.day + dayCount });
}

// 19:00 Brasília on the Brasília calendar day of the given date
export function toBrasiliaRoundStart(date: Date) {
  const { year, month, day } = getBrasiliaDateParts(date);

  return createBrasiliaDate({ year, month, day, hour: ROUND_START_HOUR });
}

export function formatBrasiliaTime(date: Date) {
  return timeFormatter.format(date);
}

export function formatBrasiliaDate(date: Date) {
  return dateFormatter.format(date);
}

export function formatBrasiliaDateTime(date: Date) {
  return dateTimeFormatter.format(date);
}

export function formatBrasiliaLongDate(date: Date) {
  return longDateFormatter.format(date);
}

function getBrasiliaOffset(timestamp: number) {
  const { year, month, day, hour, minute, second } = getBrasiliaDateParts(new Date(timestamp));

  return Date.UTC(year, month - 1, day, hour, minute, second) - timestamp;
}
