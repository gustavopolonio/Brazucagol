import { useCallback, useEffect, useRef, useState } from "react";

import type { ManualGoalActionType } from "@/lib/socket-events";

import { createPenaltyAttempt, type PenaltyAttempt } from "./penaltyAttempt";
import type { PenaltyResultSource } from "./penaltyResult";
import { advancePenaltySequence, INITIAL_PENALTY_SEQUENCE, LONGEST_FRAME_SECONDS, type KickMoments, type PenaltySequence, type PenaltySequenceEvent } from "./penaltySequence";

/** Runs the sequence with its own clock, so it also ends when the 3D scene cannot be drawn. */
export function usePenaltySequence(actionType: ManualGoalActionType, resultSource: PenaltyResultSource, onFinished: () => void) {
  // The scene reads the time from the ref at every frame; the state only changes with the phase.
  const sequenceRef = useRef<PenaltySequence>(INITIAL_PENALTY_SEQUENCE);
  const [sequence, setSequence] = useState<PenaltySequence>(INITIAL_PENALTY_SEQUENCE);
  const attemptRef = useRef<PenaltyAttempt | null>(null);

  const sendEvent = useCallback((event: PenaltySequenceEvent) => {
    const previous = sequenceRef.current;
    const next = advancePenaltySequence(previous, event);
    sequenceRef.current = next;
    if (next.phase !== previous.phase || next.kickTypeId !== previous.kickTypeId || next.isFinished !== previous.isFinished) setSequence(next);
  }, []);

  useEffect(() => {
    const attempt = createPenaltyAttempt({ actionType, resultSource, getSequence: () => sequenceRef.current, sendEvent });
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
  }, [actionType, resultSource, sendEvent]);

  useEffect(() => {
    if (sequence.isFinished) onFinished();
  }, [onFinished, sequence.isFinished]);

  const startChoosing = useCallback((kickMoments: Record<string, KickMoments>) => sendEvent({ type: "sceneReady", kickMoments }), [sendEvent]);
  const failScene = useCallback(() => sendEvent({ type: "sceneFailed" }), [sendEvent]);
  const requestClose = useCallback(() => sendEvent({ type: "closeRequested" }), [sendEvent]);
  const chooseKick = useCallback((kickTypeId: string) => void attemptRef.current?.chooseKick(kickTypeId), []);

  return { sequence, sequenceRef, startChoosing, failScene, chooseKick, requestClose };
}
