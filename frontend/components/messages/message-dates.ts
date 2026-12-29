/** The dates of the messages are in the time zone of the device. */
const timeFormatter = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" });
const dateFormatter = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" });
const shortDateFormatter = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit" });

/** `YYYY-MM-DD` */
export function getLocalDateValue(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

export function formatLocalTime(date: Date) {
  return timeFormatter.format(date);
}

export function formatLocalDateTime(date: Date) {
  return `${dateFormatter.format(date)} às ${timeFormatter.format(date)}`;
}

/** The time of a message of today, or the day of an older one. */
export function formatLastMessageDate(date: Date, now: Date) {
  return getLocalDateValue(date) === getLocalDateValue(now)
    ? timeFormatter.format(date)
    : shortDateFormatter.format(date);
}
