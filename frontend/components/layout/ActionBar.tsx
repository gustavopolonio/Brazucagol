"use client";

import dynamic from "next/dynamic";
import { useSyncExternalStore, type MouseEvent, type MouseEventHandler } from "react";

import { ActionButton } from "@/components/layout/ActionButton";
import type { ActionButtonData } from "@/components/layout/layoutTypes";
import { useActionBar } from "@/components/layout/useActionBar";
import { isPenaltyForcedReady } from "@/components/penalty/penaltyDevelopmentOptions";
import { PenaltyLoading } from "@/components/penalty/PenaltyLoading";
import { cn } from "@/lib/cn";
import type { GoalActionType } from "@/lib/socket-events";
import { usePenaltySceneStore } from "@/stores/penaltySceneStore";

// Only downloaded when the player takes a penalty.
const PenaltyScene = dynamic(() => import("@/components/penalty/PenaltyScene").then((penaltyModule) => penaltyModule.PenaltyScene), {
  loading: PenaltyLoading,
  ssr: false,
});

const actionButtons: ActionButtonData[] = [
  {
    id: "auto",
    label: "AUTO",
    primaryColor: "var(--action-auto-primary)",
    secondaryColor: "var(--action-auto-secondary)",
  },
  {
    id: "penalty",
    label: "PÊNALTI",
    primaryColor: "var(--action-penalty-primary)",
    secondaryColor: "var(--action-penalty-secondary)",
  },
  {
    id: "free_kick",
    label: "FALTA",
    primaryColor: "var(--action-free-kick-primary)",
    secondaryColor: "var(--action-free-kick-secondary)",
  },
  {
    id: "trail",
    label: "TIKI-TAKA",
    primaryColor: "var(--action-trail-primary)",
    secondaryColor: "var(--action-trail-secondary)",
  },
];

const subscribeToNothing = () => () => {};

export function ActionBar() {
  const { attemptGoal, buttonStates, message } = useActionBar();
  const isPenaltyOpen = usePenaltySceneStore((state) => state.isOpen);
  const openPenalty = usePenaltySceneStore((state) => state.open);
  const closePenalty = usePenaltySceneStore((state) => state.close);
  const isPenaltyReady = useSyncExternalStore(subscribeToNothing, isPenaltyForcedReady, () => false);

  function handlePenaltyClick(event: MouseEvent<HTMLButtonElement>) {
    // Safari does not focus a tapped button, and the scene gives the focus back to whatever had it.
    event.currentTarget.focus();
    openPenalty();
  }

  // The penalty only opens the 3D scene, which makes the attempt.
  const clickHandlers: Partial<Record<GoalActionType, MouseEventHandler<HTMLButtonElement>>> = {
    free_kick: () => attemptGoal("free_kick"),
    penalty: handlePenaltyClick,
    trail: () => attemptGoal("trail"),
  };

  return (
    <section className="relative mx-auto w-115">
      <div
        aria-live="polite"
        className="pointer-events-none absolute inset-x-0 bottom-full mb-2 flex justify-center"
      >
        {message ? (
          <p
            className={cn(
              "rounded-full bg-black/60 px-5 py-2 text-center text-sm font-black text-white",
              message.tone === "goal" && "text-xl text-(--homepage-logo-gol)",
            )}
          >
            {message.text}
          </p>
        ) : null}
      </div>
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        {actionButtons.map((actionButton) => (
          <ActionButton
            key={actionButton.id}
            actionButton={actionButton}
            isForcedReady={actionButton.id === "penalty" && isPenaltyReady}
            isInformational={actionButton.id === "auto"}
            onClick={clickHandlers[actionButton.id]}
            state={buttonStates[actionButton.id]}
          />
        ))}
      </div>
      {isPenaltyOpen ? <PenaltyScene onClose={closePenalty} /> : null}
    </section>
  );
}
