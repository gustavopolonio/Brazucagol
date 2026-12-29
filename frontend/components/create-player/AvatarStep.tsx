"use client";

import { useState } from "react";

import { Avatar3dEditor } from "@/components/avatar3d/Avatar3dEditor";
import { Avatar3dViewer } from "@/components/avatar3d/Avatar3dViewer";
import { StepButtons } from "@/components/create-player/StepButtons";
import { Button } from "@/components/ui/Button";
import { usePlayerAvatar3dStore } from "@/stores/playerAvatar3dStore";

/** The look goes to the store that the game already uses. It is not saved in the server yet (#152). */
export function AvatarStep({ onBack, onContinue }: Readonly<{ onBack: () => void; onContinue: () => void }>) {
  const { avatar3dConfig, ownedOptionIds, setAvatar3dConfig } = usePlayerAvatar3dStore();
  const [isEditorOpen, setIsEditorOpen] = useState(false);

  return (
    <div className="space-y-5">
      <div className="flex flex-col items-center gap-4">
        <Avatar3dViewer
          className="h-[320px] w-full max-w-sm rounded-[18px] border border-[var(--homepage-panel-divider)] bg-white"
          config={avatar3dConfig}
          isPaused={isEditorOpen}
        />
        <Button
          className="rounded-full px-6 py-3 text-sm font-black"
          onClick={() => setIsEditorOpen(true)}
          variant="secondary"
        >
          Editar visual
        </Button>
        <p className="text-center text-sm font-semibold text-[var(--homepage-panel-text)]">
          Por enquanto o visual não fica salvo na sua conta: ele volta ao padrão quando a página é recarregada.
        </p>
      </div>

      <StepButtons onBack={onBack} onContinue={onContinue} />

      {isEditorOpen ? (
        <Avatar3dEditor
          currentConfig={avatar3dConfig}
          onClose={() => setIsEditorOpen(false)}
          onDraftChange={() => {}}
          onEquipped={() => {}}
          onSave={(config) => {
            setAvatar3dConfig(config);

            return Promise.resolve(null);
          }}
          open
          ownedOptionIds={ownedOptionIds}
          restoredDraft={null}
          showsSavedAvatars={false}
        />
      ) : null}
    </div>
  );
}
