import { useCallback, useEffect, useRef, useState } from "react";

import type { KickActionId } from "./penaltyKickTypes";
import { startPenaltyResultDeadline, type PenaltyResultDeadline } from "./penaltyResultDeadline";
import { advancePenaltySequence, INITIAL_PENALTY_SEQUENCE, LONGEST_FRAME_SECONDS, type KickMoments, type PenaltySequence, type PenaltySequenceEvent } from "./penaltySequence";
import type { RequestPenaltyResult } from "./usePenaltyResult";

/** Runs the sequence with its own clock, so it also ends when the 3D scene cannot be drawn. */
export function usePenaltySequence(actionId: KickActionId, requestResult: RequestPenaltyResult, onFinished: () => void) {
  // The scene reads the time from the ref at every frame; the state only changes with the phase.
  const [sequence, setSequence] = useState<PenaltySequence>(() => ({ ...INITIAL_PENALTY_SEQUENCE, actionId }));
  const sequenceRef = useRef<PenaltySequence>(sequence);
  const isMountedRef = useRef(false);
  const deadlineRef = useRef<PenaltyResultDeadline | null>(null);

  const sendEvent = useCallback((event: PenaltySequenceEvent) => {
    const previous = sequenceRef.current;
    const next = advancePenaltySequence(previous, event);
    sequenceRef.current = next;
    if (next.phase !== previous.phase || next.kickTypeId !== previous.kickTypeId || next.isFinished !== previous.isFinished) setSequence(next);
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    let lastTime = performance.now();
    let request = window.requestAnimationFrame(function passTime(time) {
      request = window.requestAnimationFrame(passTime);
      sendEvent({ type: "timePassed", seconds: Math.min(LONGEST_FRAME_SECONDS, Math.max(0, time - lastTime) / 1000) });
      lastTime = time;
      deadlineRef.current?.check();
    });
    return () => {
      isMountedRef.current = false;
      deadlineRef.current?.cancel();
      window.cancelAnimationFrame(request);
    };
  }, [sendEvent]);

  useEffect(() => {
    if (sequence.isFinished) onFinished();
  }, [onFinished, sequence.isFinished]);

  const startChoosing = useCallback((kickMoments: Record<string, KickMoments>) => sendEvent({ type: "sceneReady", kickMoments }), [sendEvent]);
  const failScene = useCallback(() => sendEvent({ type: "sceneFailed" }), [sendEvent]);
  const requestClose = useCallback(() => sendEvent({ type: "closeRequested" }), [sendEvent]);

  const chooseKick = useCallback(async (kickTypeId: string) => {
    if (sequenceRef.current.phase !== "choosing" || sequenceRef.current.kickTypeId !== null) return;
    sendEvent({ type: "kickChosen", kickTypeId });
    const deadline = startPenaltyResultDeadline(() => sendEvent({ type: "resultTimedOut" }));
    deadlineRef.current = deadline;
    try {
      const { outcome } = await requestResult(sequenceRef.current.actionId);
      if (isMountedRef.current) sendEvent({ type: "resultReceived", outcome });
    } catch {
      if (isMountedRef.current) sendEvent({ type: "resultFailed" });
    } finally {
      deadline.cancel();
    }
  }, [requestResult, sendEvent]);

  return { sequence, sequenceRef, startChoosing, failScene, chooseKick, requestClose };
}
