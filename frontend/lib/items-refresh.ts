import type { ItemLot } from "./item-lots.ts";
import { keepLastData, type KeptData } from "./keep-last-data.ts";

const REFRESH_INTERVAL_MILLISECONDS = 60_000;
/** Shorter than the interval, so that a request without an answer ends before the next one starts. */
const REQUEST_TIMEOUT_MILLISECONDS = 15_000;

/** A lot of a season without dates counts too, because the season can get them at any moment. */
export function hasExpiringLot(items: { lots: ItemLot[] }[]): boolean {
  return items.some(({ lots }) => lots.some(({ expiryType }) => expiryType !== "never"));
}

/**
 * Calls `onRefresh` once a minute while the tab is visible, and when it becomes visible again. It never looks at the
 * date of this device, which can be wrong: only the server says what expired. Returns the function that stops it.
 */
export function startItemsRefresh(onRefresh: () => void): () => void {
  function refreshIfVisible() {
    if (document.visibilityState === "visible") {
      onRefresh();
    }
  }

  const interval = setInterval(refreshIfVisible, REFRESH_INTERVAL_MILLISECONDS);
  document.addEventListener("visibilitychange", refreshIfVisible);

  return () => {
    clearInterval(interval);
    document.removeEventListener("visibilitychange", refreshIfVisible);
  };
}

/** `keepLastData` for items that are loaded again by themselves: no answer in time is a failure too. */
export function keepLastItems<Data>(
  load: (signal: AbortSignal) => Promise<Data>,
): (signal: AbortSignal) => Promise<KeptData<Data>> {
  return keepLastData((signal) => load(AbortSignal.any([signal, AbortSignal.timeout(REQUEST_TIMEOUT_MILLISECONDS)])));
}
