export function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

export function mix(from: number, to: number, amount: number): number {
  return from + (to - from) * amount;
}

/** Soft start and soft end. */
export function smoothStep(amount: number): number {
  const progress = clamp01(amount);
  return progress * progress * (3 - 2 * progress);
}
