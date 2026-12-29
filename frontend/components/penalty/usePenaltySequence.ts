import { useCallback, useEffect, useRef, useState } from "react";

import { createPenaltyAttempt, type PenaltyAttempt } from "./penaltyAttempt";
import type { KickActionId } from "./penaltyKickTypes";
import type { PenaltyResultSource } from "./penaltyResult";
import { advancePenaltySequence, INITIAL_PENALTY_SEQUENCE, LONGEST_FRAME_SECONDS, type KickMoments, type PenaltySequence, type PenaltySequenceEvent } from "./penaltySequence";

/** Runs the sequence with its own clock, so it also ends when the 3D scene cannot be drawn. */
export function usePenaltySequence(actionId: KickActionId, resultSource: PenaltyResultSource, onFinished: () => void) {
  // The scene reads the time from the ref at every frame; the state only changes with the phase.
  const [sequence, setSequence] = useState<PenaltySequence>(() => ({ ...INITIAL_PENALTY_SEQUENCE, actionId }));
  const sequenceRef = useRef<PenaltySequence>(sequence);
  const attemptRef = useRef<PenaltyAttempt | null>(null);

  const sendEvent = useCallback((event: PenaltySequenceEvent) => {
    const previous = sequenceRef.current;
    const next = advancePenaltySequence(previous, event);
    sequenceRef.current = next;
    if (next.phase !== previous.phase || next.kickTypeId !== previous.kickTypeId || next.isFinished !== previous.isFinished) setSequence(next);
  }, []);

  useEffect(() => {
    const attempt = createPenaltyAttempt({ actionType: actionId, resultSource, getSequence: () => sequenceRef.current, sendEvent });
    attemptRef.current = attempt;
    let lastTime = performance.now();
    let request = window.requestAnimationFrame(function passTime(time) {
      request = window.requestAnimationFrame(passTime);
      sendEvent({ type: "timePassed", seconds: Math.min(LONGEST_FRAME_SECONDS, Math.max(0, time - lastTime) / 1000) });
      lastTime = time;
      attempt.checkDeadline();
    });
    return () => {
      attempt.cancel();
      window.cancelAnimationFrame(request);
    };
  }, [actionId, resultSource, sendEvent]);

  useEffect(() => {
    if (sequence.isFinished) onFinished();
  }, [onFinished, sequence.isFinished]);

  const startChoosing = useCallback((kickMoments: Record<string, KickMoments>) => sendEvent({ type: "sceneReady", kickMoments }), [sendEvent]);
  const failScene = useCallback(() => sendEvent({ type: "sceneFailed" }), [sendEvent]);
  const requestClose = useCallback(() => sendEvent({ type: "closeRequested" }), [sendEvent]);
  const chooseKick = useCallback((kickTypeId: string) => void attemptRef.current?.chooseKick(kickTypeId), []);

  return { sequence, sequenceRef, startChoosing, failScene, chooseKick, requestClose };
}
