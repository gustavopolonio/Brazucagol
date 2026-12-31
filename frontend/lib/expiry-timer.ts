import type { ItemLot } from "./item-lots.ts";

/** Also how often the time left on the screen is updated. A computer that slept notices the expiry within it. */
const LONGEST_WAIT_MILLISECONDS = 60_000;
/** The clock of the server can be a little behind, and then it still answers with the lot that expired here. */
const FIRST_RETRIES_WAIT_MILLISECONDS = 5_000;

/** In milliseconds, or `null` when nothing expires. It is in the past when the server did not notice it yet. */
export function getNextExpiration(items: { lots: ItemLot[] }[]): number | null {
  const expirations = items
    .flatMap(({ lots }) => lots)
    .flatMap(({ expiresAt }) => (expiresAt === null ? [] : [Date.parse(expiresAt)]));

  return expirations.length > 0 ? Math.min(...expirations) : null;
}

function getWait(nextExpiration: number | null): number {
  const timeLeft = nextExpiration === null ? LONGEST_WAIT_MILLISECONDS : nextExpiration - Date.now();

  if (timeLeft > 0) {
    return Math.min(timeLeft, LONGEST_WAIT_MILLISECONDS);
  }

  return timeLeft > -LONGEST_WAIT_MILLISECONDS ? FIRST_RETRIES_WAIT_MILLISECONDS : LONGEST_WAIT_MILLISECONDS;
}

/**
 * Calls `onExpired` when the date passes, and again until it is stopped: only the server says that something expired,
 * and the clock of this device can be ahead. Returns the function that stops it.
 */
export function startExpiryTimer({
  nextExpiration,
  onExpired,
  onTick,
}: {
  nextExpiration: number | null;
  onExpired: () => void;
  onTick: (currentDate: Date) => void;
}): () => void {
  let timer: ReturnType<typeof setTimeout>;

  function schedule() {
    timer = setTimeout(() => {
      schedule();
      onTick(new Date());

      if (nextExpiration !== null && nextExpiration <= Date.now()) {
        onExpired();
      }
    }, getWait(nextExpiration));
  }

  schedule();

  return () => clearTimeout(timer);
}
