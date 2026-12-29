"use client";

import dynamic from "next/dynamic";
import { useSyncExternalStore, type MouseEvent } from "react";

import { ActionButton } from "@/components/layout/ActionButton";
import type { ActionButtonData } from "@/components/layout/layoutTypes";
import { isKickForcedReady } from "@/components/penalty/penaltyDevelopmentOptions";
import type { KickActionId } from "@/components/penalty/penaltyKickTypes";
import { PenaltyLoading } from "@/components/penalty/PenaltyLoading";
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

// The actions that open the 3D scene.
const kickActionIds: Partial<Record<ActionButtonData["id"], KickActionId>> = { penalty: "penalty", freeKick: "free_kick" };

const subscribeToNothing = () => () => {};

export function ActionBar() {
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

  return (
    <section className="mx-auto w-115">
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        {actionButtons.map((actionButton) => {
          const kickActionId = kickActionIds[actionButton.id];

          return (
            <ActionButton
              key={actionButton.id}
              actionButton={actionButton}
              isForcedReady={kickActionId !== undefined && isForcedReady[kickActionId]}
              isInformational={actionButton.id === "auto"}
              onClick={kickActionId ? (event) => handleKickClick(event, kickActionId) : undefined}
            />
          );
        })}
      </div>
      {openActionId ? <PenaltyScene actionId={openActionId} onClose={closeScene} /> : null}
    </section>
  );
}
