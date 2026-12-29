import type { RandomSource } from "./freeKickPlace.ts";
import { smoothStep } from "./motionMath.ts";

/** The side of the goal, seen from the kicker, that the goalkeeper guesses before a free kick goes in the middle. */
export type GuessSide = "left" | "right";

/** Another side for each kick. Only for the eyes: the server does not know it. */
export function pickGuessSide(random: RandomSource = Math.random): GuessSide {
  return random() < 0.5 ? "left" : "right";
}

/** Plays only the start of a clip and then the same backwards: a dive becomes a step to the side and back. */
export type ThereAndBack = {
  // The moment of the clip in which he turns back.
  clipSeconds: number;
  thereSeconds: number;
  pauseSeconds: number;
  backSeconds: number;
};

export function getThereAndBackDuration({ thereSeconds, pauseSeconds, backSeconds }: ThereAndBack): number {
  return thereSeconds + pauseSeconds + backSeconds;
}

/** The moment of the clip to show, this many seconds after he started. */
export function getThereAndBackClipSeconds({ clipSeconds, thereSeconds, pauseSeconds, backSeconds }: ThereAndBack, seconds: number): number {
  const thereAmount = smoothStep(seconds / thereSeconds);
  const backAmount = smoothStep((seconds - thereSeconds - pauseSeconds) / backSeconds);
  return clipSeconds * (thereAmount - backAmount);
}
