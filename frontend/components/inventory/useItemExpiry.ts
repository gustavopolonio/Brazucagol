"use client";

import { useEffect, useEffectEvent, useState } from "react";

import { getNextExpiration, startExpiryTimer } from "@/lib/expiry-timer";
import type { PlayerItem } from "@/lib/inventory-api";

/**
 * Loads the items again when one of them expires with the screen open, so it is not offered anymore. `items` are the
 * ones that can be used, or none until they are loaded. Returns the current date, for the time left of each item.
 */
export function useItemExpiry(items: Pick<PlayerItem, "lots">[], refreshItems: () => void): Date {
  const [currentDate, setCurrentDate] = useState(() => new Date());
  const nextExpiration = getNextExpiration(items);
  const handleExpired = useEffectEvent(refreshItems);

  useEffect(
    () => startExpiryTimer({ nextExpiration, onExpired: () => handleExpired(), onTick: setCurrentDate }),
    [nextExpiration],
  );

  return currentDate;
}
