"use client";

import { useState } from "react";

import type { Avatar3dConfig, Avatar3dKit } from "@/components/avatar3d/avatar3dConfig";
import { Avatar3dEditor } from "@/components/avatar3d/Avatar3dEditor";
import { Avatar3dViewer } from "@/components/avatar3d/Avatar3dViewer";
import { StepButtons } from "@/components/create-player/StepButtons";
import { Button } from "@/components/ui/Button";

/** The server only gets the look with the rest of the player, after the review. */
export function AvatarStep({
  avatar3dConfig,
  clubKit,
  onBack,
  onChooseAvatar,
  onContinue,
}: Readonly<{
  avatar3dConfig: Avatar3dConfig;
  /** Of the club that was chosen. */
  clubKit?: Avatar3dKit;
  onBack: () => void;
  onChooseAvatar: (avatar3dConfig: Avatar3dConfig) => void;
  onContinue: () => void;
}>) {
  const [isEditorOpen, setIsEditorOpen] = useState(false);

  return (
    <div className="space-y-5">
      <div className="flex flex-col items-center gap-4">
        <Avatar3dViewer
          className="h-[320px] w-full max-w-sm rounded-[18px] border border-[var(--homepage-panel-divider)] bg-white"
          clubKit={clubKit}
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
      </div>

      <StepButtons onBack={onBack} onContinue={onContinue} />

      {isEditorOpen ? (
        <Avatar3dEditor
          clubKit={clubKit}
          currentConfig={avatar3dConfig}
          onClose={() => setIsEditorOpen(false)}
          onDraftChange={() => {}}
          onEquipped={() => {}}
          onSave={(config) => {
            onChooseAvatar(config);

            return Promise.resolve(null);
          }}
          open
          ownedOptionIds={[]}
          restoredDraft={null}
          showsSavedAvatars={false}
        />
      ) : null}
    </div>
  );
}
