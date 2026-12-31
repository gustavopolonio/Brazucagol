export const HOUR_SECONDS = 60 * 60;
export const DAY_SECONDS = 24 * HOUR_SECONDS;

/** The most active VIP that a player can have. A copy of `backend/src/config/vip.ts`. */
export const MAX_ACTIVE_VIP_SECONDS = 21 * DAY_SECONDS;

function formatUnit(amount: number, singularUnit: string): string {
  return `${amount} ${singularUnit}${amount === 1 ? "" : "s"}`;
}

/** Rounded down, to hours or to minutes in less than a day: a player that is told that 6 days fit can always use 6 days. */
export function formatVipTime(seconds: number): string {
  const days = Math.floor(seconds / DAY_SECONDS);
  const hours = Math.floor((seconds % DAY_SECONDS) / HOUR_SECONDS);
  const minutes = days > 0 ? 0 : Math.floor((seconds % HOUR_SECONDS) / 60);
  const parts = [
    { amount: days, unit: "dia" },
    { amount: hours, unit: "hora" },
    { amount: minutes, unit: "minuto" },
  ].filter(({ amount }) => amount > 0);

  return parts.length > 0
    ? parts.map(({ amount, unit }) => formatUnit(amount, unit)).join(" e ")
    : "menos de 1 minuto";
}
