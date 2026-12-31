"use client";

import { Download, Share2 } from "lucide-react";
import dynamic from "next/dynamic";
import Image from "next/image";

import type { StoryPlayer } from "@/components/share/share-view";
import { STORY_HEIGHT, STORY_WIDTH } from "@/components/share/story-image";
import { useStoryImage } from "@/components/share/useStoryImage";
import { ActionFeedbackBox } from "@/components/ui/ActionFeedbackBox";
import { Button } from "@/components/ui/Button";
import { ServerFailure } from "@/components/ui/ServerDataContent";

const BUTTON_CLASS_NAME = "gap-2 rounded-full px-6 py-3 text-sm font-black";

const Avatar3dPicture = dynamic(
  () => import("@/components/avatar3d/Avatar3dPicture").then((module) => module.Avatar3dPicture),
  { ssr: false },
);

export function StoryImageBox({ player }: Readonly<{ player: StoryPlayer }>) {
  const {
    clubKit,
    download,
    feedback,
    hasFailed,
    imageUrl,
    isAvatarNeeded,
    kitText,
    onAvatarDrawn,
    onAvatarFailed,
    retry,
    share,
  } = useStoryImage(player);

  return (
    <div className="space-y-3">
      {isAvatarNeeded ? (
        <Avatar3dPicture
          clubKit={clubKit}
          config={player.avatar3dConfig}
          isCaptain={player.profile.club?.role === "captain"}
          key={kitText}
          onDrawn={onAvatarDrawn}
          onFailure={onAvatarFailed}
        />
      ) : null}

      {hasFailed ? (
        <ServerFailure message="Não foi possível criar a sua imagem." onReload={retry} />
      ) : (
        <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-center">
          <div className="relative aspect-9/16 w-full max-w-[240px] shrink-0 overflow-hidden rounded-[18px] border border-[var(--homepage-panel-divider)] bg-black/5">
            {imageUrl ? (
              <Image
                alt={`Imagem para o Story de ${player.profile.name}`}
                className="h-full w-full object-contain"
                height={STORY_HEIGHT}
                src={imageUrl}
                unoptimized
                width={STORY_WIDTH}
              />
            ) : (
              <p className="flex h-full items-center justify-center p-4 text-center font-bold" role="status">
                Criando a sua imagem...
              </p>
            )}
          </div>

          <div className="flex flex-col items-center gap-3 sm:items-start">
            <Button className={BUTTON_CLASS_NAME} disabled={!imageUrl} onClick={share} variant="primary">
              <Share2 className="h-4 w-4" strokeWidth={3} />
              Compartilhar no Instagram
            </Button>
            <Button className={BUTTON_CLASS_NAME} disabled={!imageUrl} onClick={download} variant="secondary">
              <Download className="h-4 w-4" strokeWidth={3} />
              Baixar imagem
            </Button>
            <p className="text-sm font-semibold">
              No celular, escolha o Instagram e depois &quot;Story&quot;. Se ele não aparecer, baixe a imagem e poste ela
              pelo aplicativo.
            </p>
          </div>
        </div>
      )}

      {feedback ? <ActionFeedbackBox feedback={feedback} /> : null}
    </div>
  );
}
