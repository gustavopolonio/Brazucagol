"use client";

import dynamic from "next/dynamic";
import { useSyncExternalStore, type MouseEvent } from "react";

import { ActionButton } from "@/components/layout/ActionButton";
import type { ActionButtonData } from "@/components/layout/layoutTypes";
import { useActionBar } from "@/components/layout/useActionBar";
import { isKickForcedReady } from "@/components/penalty/penaltyDevelopmentOptions";
import type { KickActionId } from "@/components/penalty/penaltyKickTypes";
import { PenaltyLoading } from "@/components/penalty/PenaltyLoading";
import { cn } from "@/lib/cn";
import type { GoalActionType } from "@/lib/socket-events";
import { usePenaltySceneStore } from "@/stores/penaltySceneStore";

// Only downloaded when the player takes a penalty or a free kick.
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

// The actions that open the 3D scene.
const kickActionIds: Partial<Record<GoalActionType, KickActionId>> = { penalty: "penalty", free_kick: "free_kick" };

const subscribeToNothing = () => () => {};

export function ActionBar() {
  const { attemptGoal, buttonStates, message } = useActionBar();
  const openActionId = usePenaltySceneStore((state) => state.openActionId);
  const openScene = usePenaltySceneStore((state) => state.open);
  const closeScene = usePenaltySceneStore((state) => state.close);
  const isPenaltyForcedReady = useSyncExternalStore(subscribeToNothing, () => isKickForcedReady("penalty"), () => false);
  const isFreeKickForcedReady = useSyncExternalStore(subscribeToNothing, () => isKickForcedReady("free_kick"), () => false);
  const isForcedReady: Record<KickActionId, boolean> = { penalty: isPenaltyForcedReady, free_kick: isFreeKickForcedReady };

  function handleKickClick(event: MouseEvent<HTMLButtonElement>, actionId: KickActionId) {
    // Safari does not focus a tapped button, and the scene gives the focus back to whatever had it.
    event.currentTarget.focus();
    openScene(actionId);
  }

  // The scene makes the penalty and free kick attempts (#108, #127); the trail has no scene yet.
  const clickHandlers: Partial<Record<GoalActionType, () => void>> = {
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
        {actionButtons.map((actionButton) => {
          const kickActionId = kickActionIds[actionButton.id];

          return (
            <ActionButton
              key={actionButton.id}
              actionButton={actionButton}
              isForcedReady={kickActionId !== undefined && isForcedReady[kickActionId]}
              isInformational={actionButton.id === "auto"}
              onClick={kickActionId ? (event) => handleKickClick(event, kickActionId) : clickHandlers[actionButton.id]}
              state={buttonStates[actionButton.id]}
            />
          );
        })}
      </div>
      {openActionId ? <PenaltyScene actionId={openActionId} onClose={closeScene} /> : null}
    </section>
  );
}
