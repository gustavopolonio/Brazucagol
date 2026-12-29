import type { ManualGoalActionType } from "../../lib/socket-events.ts";
import type { PenaltyResultSource } from "./penaltyResult.ts";
import { startPenaltyResultDeadline, type PenaltyResultDeadline } from "./penaltyResultDeadline.ts";
import type { PenaltySequence, PenaltySequenceEvent } from "./penaltySequence.ts";

type CreatePenaltyAttemptOptions = {
  actionType: ManualGoalActionType;
  resultSource: PenaltyResultSource;
  getSequence: () => PenaltySequence;
  sendEvent: (event: PenaltySequenceEvent) => void;
};

/**
 * The only attempt of an open scene. It is sent when the player chooses, which is the point of no return: a scene that is
 * closed before that sends nothing.
 */
export function createPenaltyAttempt({ actionType, resultSource, getSequence, sendEvent }: CreatePenaltyAttemptOptions) {
  let isActive = true;
  let deadline: PenaltyResultDeadline | null = null;

  function sendResultEvent(event: PenaltySequenceEvent) {
    if (isActive) sendEvent(event);
  }

  async function chooseKick(kickTypeId: string): Promise<void> {
    const { phase, kickTypeId: chosenKickTypeId } = getSequence();
    if (!isActive || phase !== "choosing" || chosenKickTypeId !== null) return;
    sendEvent({ type: "kickChosen", kickTypeId });
    // Never two clocks: a result between the ends of both would be lost.
    if (!resultSource.hasOwnTimeLimit) deadline = startPenaltyResultDeadline(() => sendResultEvent({ type: "resultTimedOut" }));
    try {
      const result = await resultSource.requestResult(actionType);
      sendResultEvent(result.outcome ? { type: "resultReceived", outcome: result.outcome } : { type: "resultFailed", failureText: result.failureText });
    } catch {
      sendResultEvent({ type: "resultFailed" });
    } finally {
      deadline?.cancel();
    }
  }

  return {
    chooseKick,
    checkDeadline: () => deadline?.check(),
    // The scene is gone: a result that is still missing changes nothing here.
    cancel: () => {
      isActive = false;
      deadline?.cancel();
    },
  };
}

export type PenaltyAttempt = ReturnType<typeof createPenaltyAttempt>;
