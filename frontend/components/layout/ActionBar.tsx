"use client";

import dynamic from "next/dynamic";
import { useSyncExternalStore, type MouseEvent } from "react";

import { ActionButton } from "@/components/layout/ActionButton";
import type { ActionButtonData } from "@/components/layout/layoutTypes";
import { isPenaltyForcedReady } from "@/components/penalty/penaltyDevelopmentOptions";
import { PenaltyLoading } from "@/components/penalty/PenaltyLoading";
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
    cooldownRemainingSeconds: 0,
    cooldownTotalSeconds: 90,
  },
  {
    id: "penalty",
    label: "PÊNALTI",
    primaryColor: "var(--action-penalty-primary)",
    secondaryColor: "var(--action-penalty-secondary)",
    cooldownRemainingSeconds: 87,
    cooldownTotalSeconds: 180,
  },
  {
    id: "freeKick",
    label: "FALTA",
    primaryColor: "var(--action-free-kick-primary)",
    secondaryColor: "var(--action-free-kick-secondary)",
    cooldownRemainingSeconds: 42,
    cooldownTotalSeconds: 150,
  },
  {
    id: "trail",
    label: "TIKI-TAKA",
    primaryColor: "var(--action-trail-primary)",
    secondaryColor: "var(--action-trail-secondary)",
    cooldownRemainingSeconds: 0,
    cooldownTotalSeconds: 120,
  },
];

const subscribeToNothing = () => () => {};

export function ActionBar() {
  const isPenaltyOpen = usePenaltySceneStore((state) => state.isOpen);
  const openPenalty = usePenaltySceneStore((state) => state.open);
  const closePenalty = usePenaltySceneStore((state) => state.close);
  const isPenaltyReady = useSyncExternalStore(subscribeToNothing, isPenaltyForcedReady, () => false);

  function handlePenaltyClick(event: MouseEvent<HTMLButtonElement>) {
    // Safari does not focus a tapped button, and the scene gives the focus back to whatever had it.
    event.currentTarget.focus();
    openPenalty();
  }

  return (
    <section className="mx-auto w-115">
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        {actionButtons.map((actionButton) => (
          <ActionButton
            key={actionButton.id}
            actionButton={actionButton}
            isForcedReady={actionButton.id === "penalty" && isPenaltyReady}
            isInformational={actionButton.id === "auto"}
            onClick={actionButton.id === "penalty" ? handlePenaltyClick : undefined}
          />
        ))}
      </div>
      {isPenaltyOpen ? <PenaltyScene onClose={closePenalty} /> : null}
    </section>
  );
}
