"use client";

import dynamic from "next/dynamic";
import { useSyncExternalStore, type MouseEvent } from "react";

import { ActionButton } from "@/components/layout/ActionButton";
import type { ActionButtonData } from "@/components/layout/layoutTypes";
import { useActionBar } from "@/components/layout/useActionBar";
import { isKickForcedReady } from "@/components/penalty/penaltyDevelopmentOptions";
import { PenaltyLoading } from "@/components/penalty/PenaltyLoading";
import { cn } from "@/lib/cn";
import type { ManualGoalActionType } from "@/lib/socket-events";
import { usePenaltySceneStore } from "@/stores/penaltySceneStore";

// Only downloaded when the player opens one.
const PenaltyScene = dynamic(() => import("@/components/penalty/PenaltyScene").then((penaltyModule) => penaltyModule.PenaltyScene), {
  loading: PenaltyLoading,
  ssr: false,
});
const TrailScene = dynamic(() => import("@/components/trail/TrailScene").then((trailModule) => trailModule.TrailScene), {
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

export function ActionBar({ clubCrestImageUrl }: Readonly<{ clubCrestImageUrl?: string }>) {
  const { buttonStates, message } = useActionBar();
  const openActionId = usePenaltySceneStore((state) => state.openActionId);
  const openScene = usePenaltySceneStore((state) => state.open);
  const closeScene = usePenaltySceneStore((state) => state.close);
  const isPenaltyForcedReady = useSyncExternalStore(subscribeToNothing, () => isKickForcedReady("penalty"), () => false);
  const isFreeKickForcedReady = useSyncExternalStore(subscribeToNothing, () => isKickForcedReady("free_kick"), () => false);
  const isTrailForcedReady = useSyncExternalStore(subscribeToNothing, () => isKickForcedReady("trail"), () => false);
  const isForcedReady: Record<ManualGoalActionType, boolean> = {
    free_kick: isFreeKickForcedReady,
    penalty: isPenaltyForcedReady,
    trail: isTrailForcedReady,
  };

  // The scene makes the attempt (#108, #127, #177).
  function handleActionClick(event: MouseEvent<HTMLButtonElement>, actionId: ManualGoalActionType) {
    // Safari does not focus a tapped button, and the scene gives the focus back to whatever had it.
    event.currentTarget.focus();
    openScene(actionId);
  }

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
          const sceneActionId = actionButton.id === "auto" ? null : actionButton.id;

          return (
            <ActionButton
              key={actionButton.id}
              actionButton={actionButton}
              isForcedReady={sceneActionId !== null && isForcedReady[sceneActionId]}
              isInformational={sceneActionId === null}
              onClick={sceneActionId ? (event) => handleActionClick(event, sceneActionId) : undefined}
              state={buttonStates[actionButton.id]}
            />
          );
        })}
      </div>
      {openActionId === "trail" ? <TrailScene crestImageUrl={clubCrestImageUrl} onClose={closeScene} /> : null}
      {openActionId && openActionId !== "trail" ? <PenaltyScene actionId={openActionId} onClose={closeScene} /> : null}
    </section>
  );
}
