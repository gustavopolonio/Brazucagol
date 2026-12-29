"use client";

import { useState, type ReactNode } from "react";

import { ConfirmationModal } from "@/components/ui/ConfirmationModal";
import { InfoBox } from "@/components/ui/InfoBox";

type Confirmation = {
  confirmLabel: string;
  /** What the player may not expect from the action. */
  consequence?: string;
  message: string;
  onConfirm: () => void;
};

/** Asks before an action. The component has to render `confirmationModal`. */
export function useConfirmation(): {
  askConfirmation: (confirmation: Confirmation) => void;
  confirmationModal: ReactNode;
  } {
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);

  function handleConfirm() {
    setConfirmation(null);
    confirmation?.onConfirm();
  }

  return {
    askConfirmation: setConfirmation,
    confirmationModal: (
      <ConfirmationModal
        confirmLabel={confirmation?.confirmLabel}
        message={confirmation?.message ?? ""}
        onCancel={() => setConfirmation(null)}
        onConfirm={handleConfirm}
        open={confirmation !== null}
      >
        {confirmation?.consequence ? <InfoBox>{confirmation.consequence}</InfoBox> : null}
      </ConfirmationModal>
    ),
  };
}
