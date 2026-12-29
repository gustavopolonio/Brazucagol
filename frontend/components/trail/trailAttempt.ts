import { startPenaltyResultDeadline, type PenaltyResultDeadline } from "../penalty/penaltyResultDeadline.ts";
import type { TrailAnswer, TrailResultSource } from "./trailResult.ts";
import type { TrailSequence, TrailSequenceEvent } from "./trailSequence.ts";

type CreateTrailAttemptOptions = {
  resultSource: TrailResultSource;
  getSequence: () => TrailSequence;
  sendEvent: (event: TrailSequenceEvent) => void;
};

/**
 * The only attempt of an open scene. The first pick sends it, which is the point of no return: a scene that is closed before
 * that sends nothing. One that is closed after it, but before the result was shown, leaves it to the action bar.
 */
export function createTrailAttempt({ resultSource, getSequence, sendEvent }: CreateTrailAttemptOptions) {
  let isActive = true;
  let answer: TrailAnswer | null = null;
  let deadline: PenaltyResultDeadline | null = null;

  function sendResultEvent(event: TrailSequenceEvent) {
    if (isActive) sendEvent(event);
  }

  /** Only the first pick sends something, and never which piece it was. */
  async function pickPiece(pieceId: string): Promise<void> {
    if (!isActive) return;
    const { phase: previousPhase } = getSequence();
    sendEvent({ type: "piecePicked", pieceId });
    if (previousPhase !== "ready" || getSequence().phase !== "waiting") return;
    // Never two clocks: a result between the ends of both would be lost.
    if (!resultSource.hasOwnTimeLimit) deadline = startPenaltyResultDeadline(() => sendResultEvent({ type: "resultFailed" }));
    try {
      answer = await resultSource.requestResult();
      const { result } = answer;
      if (!isActive) answer.showInActionBar();
      else if (result.outcome === null) sendEvent({ type: "resultFailed", failureText: result.failureText });
      else sendEvent({ type: "resultReceived", isGoal: result.outcome === "goal", wrongStepDraw: Math.random() });
    } catch {
      sendResultEvent({ type: "resultFailed" });
    } finally {
      deadline?.cancel();
    }
  }

  return {
    pickPiece,
    /** The scene is gone. */
    cancel: () => {
      if (!isActive) return;
      isActive = false;
      deadline?.cancel();
      if (!getSequence().isOutcomeShown) answer?.showInActionBar();
    },
  };
}

export type TrailAttempt = ReturnType<typeof createTrailAttempt>;
