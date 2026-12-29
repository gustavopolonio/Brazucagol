import { useCallback, useSyncExternalStore } from "react";

import { getRemainingSeconds, startCountdown } from "@/lib/cooldown-countdown";

/** Counts down to the deadline, and is 0 without one. */
export function useRemainingSeconds(deadline: number | null): number {
  const subscribe = useCallback(
    (onTick: () => void) => (deadline === null ? () => {} : startCountdown(deadline, onTick)),
    [deadline],
  );
  const getSnapshot = () => (deadline === null ? 0 : getRemainingSeconds(deadline));

  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
