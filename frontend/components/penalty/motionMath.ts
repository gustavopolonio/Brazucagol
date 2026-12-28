export type Keyframe = readonly [seconds: number, value: number];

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

/** Fast start and soft end. */
export function easeOut(amount: number): number {
  return 1 - (1 - clamp01(amount)) ** 2;
}

/** Value of a list of keyframes in order of time, with soft changes between them. */
export function readKeyframes(keyframes: readonly Keyframe[], seconds: number): number {
  const nextIndex = keyframes.findIndex(([keyframeSeconds]) => keyframeSeconds > seconds);
  if (nextIndex === 0) return keyframes[0][1];
  if (nextIndex === -1) return keyframes[keyframes.length - 1][1];
  const [previousSeconds, previousValue] = keyframes[nextIndex - 1];
  const [nextSeconds, nextValue] = keyframes[nextIndex];
  return mix(previousValue, nextValue, smoothStep((seconds - previousSeconds) / (nextSeconds - previousSeconds)));
}
