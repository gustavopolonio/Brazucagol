"use client";

import { ActionButton } from "@/components/layout/ActionButton";
import type { ActionButtonData } from "@/components/layout/layoutTypes";
import { useActionBar } from "@/components/layout/useActionBar";
import { cn } from "@/lib/cn";
import type { GoalActionType } from "@/lib/socket-events";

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

export function ActionBar() {
  const { attemptGoal, buttonStates, message } = useActionBar();

  // The penalty has no entry: its button only opens the 3D scene, which makes the attempt (#108).
  const clickHandlers: Partial<Record<GoalActionType, () => void>> = {
    free_kick: () => attemptGoal("free_kick"),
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
            isInformational={actionButton.id === "auto"}
            onClick={clickHandlers[actionButton.id]}
            state={buttonStates[actionButton.id]}
          />
        ))}
      </div>
    </section>
  );
}
