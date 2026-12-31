"use client";

import { useEffect, useState } from "react";

import { STORY_FILE_NAME, type StoryPlayer } from "@/components/share/share-view";
import { createStoryFile, downloadStoryFile, shareStoryFile, type StoryFile } from "@/components/share/story-file";
import { createStoryImage, type StoryDrawing } from "@/components/share/story-image";
import { useStoryDrawing } from "@/components/share/useStoryDrawing";
import type { ActionFeedback } from "@/lib/transfer-messages";

/** Makes the image when the picture of the avatar arrives, and again when what it says about the player changes. */
export function useStoryImage(player: StoryPlayer) {
  const [avatarPicture, setAvatarPicture] = useState<HTMLCanvasElement | null>(null);
  const [feedback, setFeedback] = useState<ActionFeedback | null>(null);
  const [hasFailed, setHasFailed] = useState(false);
  const [image, setImage] = useState<StoryFile | null>(null);
  const drawing = useStoryDrawing(player);
  // A text, so that a new object with the same values does not draw the image again.
  const drawingKey = JSON.stringify(drawing);

  useEffect(() => {
    if (!avatarPicture || hasFailed) {
      return;
    }

    let isOutdated = false;

    createStoryImage({ ...(JSON.parse(drawingKey) as StoryDrawing), avatar: avatarPicture }).then(
      (blob) => {
        if (!isOutdated) {
          setImage(createStoryFile(blob, STORY_FILE_NAME));
        }
      },
      () => {
        if (!isOutdated) {
          setHasFailed(true);
        }
      },
    );

    return () => {
      isOutdated = true;
    };
  }, [avatarPicture, drawingKey, hasFailed]);

  useEffect(() => () => {
    if (image) {
      URL.revokeObjectURL(image.url);
    }
  }, [image]);

  return {
    download: () => {
      if (image) {
        downloadStoryFile(image);
      }
    },
    feedback,
    hasFailed,
    imageUrl: image?.url ?? null,
    /** The picture of the avatar is still missing: the screen has to render `Avatar3dPicture`. */
    isAvatarNeeded: !avatarPicture && !hasFailed,
    onAvatarDrawn: setAvatarPicture,
    onAvatarFailed: () => setHasFailed(true),
    retry: () => setHasFailed(false),
    share: async () => {
      if (!image) {
        return;
      }

      setFeedback(null);
      setFeedback(await shareStoryFile(image, "image"));
    },
  };
}
