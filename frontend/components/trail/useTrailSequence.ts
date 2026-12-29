import { useCallback, useEffect, useRef, useState } from "react";

import { createTrailAttempt, type TrailAttempt } from "./trailAttempt";
import type { TrailResultSource } from "./trailResult";
import { advanceTrailSequence, INITIAL_TRAIL_SEQUENCE, isTimedTrailPhase, TRAIL_PHASE_SECONDS, type TrailSequence, type TrailSequenceEvent } from "./trailSequence";

export function useTrailSequence(resultSource: TrailResultSource, onFinished: () => void) {
  const [sequence, setSequence] = useState<TrailSequence>(INITIAL_TRAIL_SEQUENCE);
  // The attempt reads it outside of the render.
  const sequenceRef = useRef<TrailSequence>(sequence);
  const attemptRef = useRef<TrailAttempt | null>(null);
  const { isFinished, phase } = sequence;

  const sendEvent = useCallback((event: TrailSequenceEvent) => {
    sequenceRef.current = advanceTrailSequence(sequenceRef.current, event);
    setSequence(sequenceRef.current);
  }, []);

  useEffect(() => {
    const attempt = createTrailAttempt({ resultSource, getSequence: () => sequenceRef.current, sendEvent });
    attemptRef.current = attempt;
    return () => attempt.cancel();
  }, [resultSource, sendEvent]);

  useEffect(() => {
    if (!isTimedTrailPhase(phase)) return;
    const timer = setTimeout(() => sendEvent({ type: "phaseEnded", phase }), TRAIL_PHASE_SECONDS[phase] * 1000);
    return () => clearTimeout(timer);
  }, [phase, sendEvent]);

  useEffect(() => {
    if (isFinished) onFinished();
  }, [isFinished, onFinished]);

  const startMove = useCallback(() => void attemptRef.current?.start(), []);
  const pickPiece = useCallback((pieceId: string) => sendEvent({ type: "piecePicked", pieceId }), [sendEvent]);
  const requestClose = useCallback(() => sendEvent({ type: "closeRequested" }), [sendEvent]);

  return { sequence, startMove, pickPiece, requestClose };
}
