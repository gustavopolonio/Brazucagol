"use client";

import Image from "next/image";
import { Check } from "lucide-react";
import { useState } from "react";

import type { Avatar3dConfig } from "@/components/avatar3d/avatar3dConfig";
import { AVATAR_3D_BACKGROUND_OPTIONS } from "@/components/avatar3d/avatar3dOptions";
import { ActionFeedbackBox } from "@/components/ui/ActionFeedbackBox";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { cn } from "@/lib/cn";
import type { ActionFeedback } from "@/lib/transfer-messages";

type AvatarBackgroundId = Avatar3dConfig["backgroundId"];

type PlayerAvatarBackgroundEditorProps = {
  currentBackgroundId: AvatarBackgroundId;
  onClose: () => void;
  // Returns why it was not saved: the editor then stays open. `null` when it was saved.
  onSave: (backgroundId: AvatarBackgroundId) => Promise<ActionFeedback | null>;
  open: boolean;
};

function SelectionCheck({ selected }: Readonly<{ selected: boolean }>) {
  if (!selected) {
    return null;
  }

  return (
    <span className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full border border-[var(--homepage-highlight-border)] bg-white text-[var(--rounds-highlight-text)] shadow-[0_4px_10px_rgba(0,0,0,0.14)]">
      <Check className="h-4 w-4" strokeWidth={3} />
    </span>
  );
}

export function PlayerAvatarBackgroundEditor({
  currentBackgroundId,
  onClose,
  onSave,
  open,
}: Readonly<PlayerAvatarBackgroundEditorProps>) {
  const [savingBackgroundId, setSavingBackgroundId] = useState<AvatarBackgroundId | null>(null);
  const [saveFailure, setSaveFailure] = useState<ActionFeedback | null>(null);
  const isSaving = savingBackgroundId !== null;

  async function handleSelectBackground(backgroundId: AvatarBackgroundId) {
    if (backgroundId === currentBackgroundId) {
      onClose();
      return;
    }

    setSaveFailure(null);
    setSavingBackgroundId(backgroundId);
    const failure = await onSave(backgroundId);
    setSavingBackgroundId(null);

    if (failure) {
      setSaveFailure(failure);
    } else {
      onClose();
    }
  }

  // Closed while it saves, the editor could not tell that the background was not saved.
  function handleClose() {
    if (!isSaving) {
      onClose();
    }
  }

  return (
    <Modal
      className="w-full max-w-3xl overflow-hidden rounded-[22px]"
      onClose={handleClose}
      open={open}
      title="Editar fundo"
    >
      <div className="space-y-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {AVATAR_3D_BACKGROUND_OPTIONS.map((option) => {
            const selected = currentBackgroundId === option.id;

            return (
              <Button
                aria-pressed={selected}
                className={cn(
                  "relative overflow-hidden rounded-[14px] border bg-white p-0 text-left",
                  selected
                    ? "border-[var(--homepage-highlight-border)] ring-2 ring-[rgba(132,212,0,0.32)]"
                    : "border-[var(--homepage-panel-divider)] hover:border-[var(--homepage-highlight-border)]",
                )}
                disabled={isSaving}
                key={option.id}
                onClick={() => handleSelectBackground(option.id)}
                variant="unstyled"
              >
                <SelectionCheck selected={selected} />
                <Image
                  alt=""
                  className="aspect-video w-full object-cover"
                  height={220}
                  src={option.imageUrl}
                  width={360}
                />
                <span className="block truncate border-t border-[var(--homepage-panel-divider-soft)] px-3 py-2 text-xs font-black uppercase tracking-[0.08em] text-[var(--homepage-panel-text-strong)]">
                  {savingBackgroundId === option.id ? "Salvando..." : option.label}
                </span>
              </Button>
            );
          })}
        </div>
        {saveFailure ? <ActionFeedbackBox feedback={saveFailure} /> : null}
      </div>
    </Modal>
  );
}
