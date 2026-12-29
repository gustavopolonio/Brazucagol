/** Rounded up, so that it is 0 only when the cooldown is over. */
export function getRemainingSeconds(deadlineTimestamp: number): number {
  return Math.max(0, Math.ceil((deadlineTimestamp - Date.now()) / 1000));
}

/**
 * Calls `onTick` each time the remaining seconds change, until they are 0. It always reads the clock, so a
 * tab that was hidden or a computer that slept shows the right time again. Returns the function that stops it.
 */
export function startCountdown(deadlineTimestamp: number, onTick: () => void): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;

  function scheduleNextTick() {
    const remainingMilliseconds = deadlineTimestamp - Date.now();

    if (remainingMilliseconds <= 0) {
      return;
    }

    timer = setTimeout(() => {
      onTick();
      scheduleNextTick();
    }, remainingMilliseconds % 1000 || 1000);
  }

  scheduleNextTick();

  return () => {
    if (timer) {
      clearTimeout(timer);
    }
  };
}

export function formatCooldown(remainingSeconds: number): string {
  const hours = Math.floor(remainingSeconds / 3600);
  const minutes = Math.floor((remainingSeconds % 3600) / 60);
  const seconds = remainingSeconds % 60;

  if (hours > 0) {
    return `${hours}:${padTime(minutes)}:${padTime(seconds)}`;
  }

  return `${minutes}:${padTime(seconds)}`;
}

function padTime(value: number): string {
  return value.toString().padStart(2, "0");
}
