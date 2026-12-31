"use client";

import dynamic from "next/dynamic";
import { useEffect, useEffectEvent, useRef, useState } from "react";

import { Avatar3dErrorBoundary } from "@/components/avatar3d/Avatar3dErrorBoundary";
import type { StoryPlayer } from "@/components/share/share-view";
import { loadStoryFilm, type StoryFilm } from "@/components/share/story-film";
import { createStoryLayers } from "@/components/share/story-image";
import type { StoryVideoAttempt, StoryVideoFailure } from "@/components/share/story-video";
import { useStoryDrawing } from "@/components/share/useStoryDrawing";

const Avatar3dJuggler = dynamic(
  () => import("@/components/avatar3d/Avatar3dJuggler").then((module) => module.Avatar3dJuggler),
  { ssr: false },
);

/** The code of the avatar is another download, which can also fail. */
function DownloadFailure({ onFailure }: Readonly<{ onFailure: () => void }>) {
  const handleFailure = useEffectEvent(onFailure);

  useEffect(() => handleFailure(), []);

  return null;
}

/**
 * Records one video and shows it while it is recorded. It starts alone, and removing it cancels the recording. Give another
 * `key` to record again.
 */
export function StoryVideoRecorder({
  attempt: { quality, size },
  mimeType,
  onFailure,
  onFinish,
  player,
}: Readonly<{
  attempt: StoryVideoAttempt;
  mimeType: string;
  onFailure: (failure: StoryVideoFailure) => void;
  onFinish: (video: Blob) => void;
  player: StoryPlayer;
}>) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [film, setFilm] = useState<StoryFilm | null>(null);
  const [progress, setProgress] = useState(0);
  const drawing = useStoryDrawing(player);

  // The video keeps what it said about the player when it started.
  const createFilm = useEffectEvent(async (isCancelled: () => boolean): Promise<StoryFilm | null> => {
    const canvas = canvasRef.current;

    return canvas && loadStoryFilm({
      canvas,
      isCancelled,
      loadLayers: () => createStoryLayers(drawing, size),
      mimeType,
      onFailure,
      onFinish,
      onProgress: setProgress,
      size,
    });
  });
  const handleFailure = useEffectEvent(onFailure);

  useEffect(() => {
    let isCancelled = false;
    let createdFilm: StoryFilm | null = null;

    createFilm(() => isCancelled).then(
      (newFilm) => {
        if (isCancelled) {
          newFilm?.cancel();
        } else if (newFilm) {
          createdFilm = newFilm;
          setFilm(newFilm);
        }
      },
      () => {
        if (!isCancelled) {
          handleFailure("story");
        }
      },
    );

    return () => {
      isCancelled = true;
      createdFilm?.cancel();
    };
  }, []);

  return (
    <>
      <Avatar3dErrorBoundary fallback={<DownloadFailure onFailure={() => onFailure("avatar")} />}>
        <Avatar3dJuggler
          config={player.avatar3dConfig}
          film={film}
          isCaptain={player.profile.club?.role === "captain"}
          onContextLost={() => onFailure("graphics")}
          onFailure={() => onFailure("avatar")}
          onTimeout={() => onFailure("timeout")}
          pictureWidth={size.width}
          quality={quality}
        />
      </Avatar3dErrorBoundary>
      <canvas aria-hidden className="h-full w-full" ref={canvasRef} />
      <div className="absolute inset-x-3 bottom-3 space-y-1 rounded-[12px] bg-black/65 px-3 py-2 text-center text-sm font-black text-white">
        <p>{progress > 0 ? `Gravando... ${progress}%` : "Preparando..."}</p>
        <progress aria-label="Gravação do vídeo" className="h-2 w-full" max={100} value={progress} />
      </div>
    </>
  );
}
