// Real time the kicker waits for the result after the player chose.
export const PENALTY_RESULT_TIMEOUT_MILLISECONDS = 8000;

export type PenaltyResultDeadline = {
  // Also works when the timer was asleep (locked phone): call it when the page draws again.
  check: () => void;
  cancel: () => void;
};

/**
 * Calls `onTimeout` once after eight seconds of the clock on the wall. It has nothing to do with the clock of the
 * animations, which slows down with the frames and stops in a hidden tab.
 */
export function startPenaltyResultDeadline(onTimeout: () => void): PenaltyResultDeadline {
  const deadline = Date.now() + PENALTY_RESULT_TIMEOUT_MILLISECONDS;
  let isActive = true;

  function expire() {
    if (!isActive) return;
    cancel();
    onTimeout();
  }

  const timer = setTimeout(expire, PENALTY_RESULT_TIMEOUT_MILLISECONDS);

  function cancel() {
    isActive = false;
    clearTimeout(timer);
  }

  return {
    check: () => {
      if (Date.now() >= deadline) expire();
    },
    cancel,
  };
}
