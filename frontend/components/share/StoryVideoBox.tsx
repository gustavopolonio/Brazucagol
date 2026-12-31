"use client";

import { Download, Share2, Video, X } from "lucide-react";
import type { ReactNode } from "react";

import type { StoryPlayer } from "@/components/share/share-view";
import { StoryVideoRecorder } from "@/components/share/StoryVideoRecorder";
import { getStoryVideoFailureText, UNSUPPORTED_VIDEO_TEXT, VIDEO_SECONDS } from "@/components/share/story-video";
import type { useStoryVideo } from "@/components/share/useStoryVideo";
import { ActionFeedbackBox } from "@/components/ui/ActionFeedbackBox";
import { Button } from "@/components/ui/Button";
import { InfoBox } from "@/components/ui/InfoBox";
import { ServerFailure } from "@/components/ui/ServerDataContent";

const BUTTON_CLASS_NAME = "gap-2 rounded-full px-6 py-3 text-sm font-black";

export function StoryVideoBox({
  player,
  storyVideo,
}: Readonly<{
  player: StoryPlayer;
  storyVideo: ReturnType<typeof useStoryVideo>;
}>) {
  const { cancel, download, fail, feedback, finish, mimeType, share, start, state } = storyVideo;

  if (mimeType === null) {
    return <InfoBox>{UNSUPPORTED_VIDEO_TEXT}</InfoBox>;
  }

  switch (state.status) {
  case "idle":
    return (
      <StoryVideoLayout
        actions={
          <>
            <Button className={BUTTON_CLASS_NAME} disabled={!mimeType} onClick={start} variant="primary">
              <Video className="h-4 w-4" strokeWidth={3} />
              Gravar vídeo
            </Button>
            <p className="text-sm font-semibold">
              O vídeo é gravado neste aparelho e não tem som. Deixe esta tela aberta até o fim.
            </p>
          </>
        }
      >
        <p className="flex h-full items-center justify-center p-4 text-center font-bold">
          O seu jogador fazendo embaixadinhas, em um vídeo de {Math.round(VIDEO_SECONDS)} segundos.
        </p>
      </StoryVideoLayout>
    );

  case "recording":
    return (
      <StoryVideoLayout
        actions={
          <>
            <Button className={BUTTON_CLASS_NAME} onClick={cancel} variant="secondary">
              <X className="h-4 w-4" strokeWidth={3} />
              Cancelar
            </Button>
            <p className="text-sm font-semibold">Deixe esta tela aberta até o fim da gravação.</p>
            {state.notice ? (
              <p className="text-sm font-black" role="status">
                {state.notice}
              </p>
            ) : null}
          </>
        }
      >
        {state.isPageHidden ? null : (
          <StoryVideoRecorder
            attempt={state.attempt}
            key={state.attempt.id}
            mimeType={mimeType ?? ""}
            onFailure={fail}
            onFinish={finish}
            player={player}
          />
        )}
      </StoryVideoLayout>
    );

  case "failed":
    return <ServerFailure message={getStoryVideoFailureText(state.failure)} onReload={start} />;

  case "ready":
    return (
      <div className="space-y-3">
        <StoryVideoLayout
          actions={
            <>
              <Button className={BUTTON_CLASS_NAME} onClick={share} variant="primary">
                <Share2 className="h-4 w-4" strokeWidth={3} />
                Compartilhar no Instagram
              </Button>
              <Button className={BUTTON_CLASS_NAME} onClick={download} variant="secondary">
                <Download className="h-4 w-4" strokeWidth={3} />
                Baixar vídeo
              </Button>
              <Button className={BUTTON_CLASS_NAME} onClick={start} variant="secondary">
                <Video className="h-4 w-4" strokeWidth={3} />
                Gravar de novo
              </Button>
              <p className="text-sm font-semibold">
                No celular, escolha o Instagram e depois &quot;Story&quot;. Se ele não aparecer, baixe o vídeo e poste ele
                pelo aplicativo.
              </p>
            </>
          }
        >
          <video
            aria-label={`Vídeo para o Story de ${player.profile.name}`}
            autoPlay
            className="h-full w-full object-contain"
            controls
            loop
            muted
            onError={() => fail("recorder")}
            playsInline
            src={state.video.url}
          />
        </StoryVideoLayout>
        {feedback ? <ActionFeedbackBox feedback={feedback} /> : null}
      </div>
    );
  }
}

function StoryVideoLayout({ actions, children }: Readonly<{ actions: ReactNode; children: ReactNode }>) {
  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-center">
      <div className="relative aspect-9/16 w-full max-w-[240px] shrink-0 overflow-hidden rounded-[18px] border border-[var(--homepage-panel-divider)] bg-black/5">
        {children}
      </div>
      <div className="flex flex-col items-center gap-3 sm:items-start">{actions}</div>
    </div>
  );
}
