"use client";

import { useEffect, useState } from "react";

import { toAvatar3dKit } from "@/components/avatar3d/avatar3dKit";
import { getAvatar3dBackgroundImageUrl } from "@/components/avatar3d/avatar3dOptions";
import { useInviteLink } from "@/components/invite/useInvite";
import { shareStory, STORY_FILE_NAME, type StoryPlayer } from "@/components/share/share-view";
import { createStoryImage, getStoryTexts, type StoryTexts } from "@/components/share/story-image";
import { getImageUrl } from "@/lib/image-url";
import { OFFICIAL_INSTAGRAM_HANDLE } from "@/lib/instagram";
import type { ActionFeedback } from "@/lib/transfer-messages";

type StoryImage = { file: File; url: string };

type StoryDrawing = {
  backgroundUrl: string;
  crestUrl: string | undefined;
  texts: StoryTexts;
};

/** A computer can also share a file, but not to Instagram: there the image is always downloaded. */
function canShareToPhoneApps(file: File): boolean {
  return window.matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] }) === true;
}

function downloadImage({ url }: StoryImage): void {
  const anchor = document.createElement("a");
  anchor.download = STORY_FILE_NAME;
  anchor.href = url;
  anchor.click();
}

/** Makes the image when the picture of the avatar arrives, and again when what it says about the player changes. */
export function useStoryImage({ avatar3dConfig, inviteCode, profile }: StoryPlayer) {
  const clubKit = toAvatar3dKit(profile.club);
  const kitText = JSON.stringify(clubKit);
  const [drawnAvatar, setDrawnAvatar] = useState<{ kitText: string; picture: HTMLCanvasElement } | null>(null);
  // The profile is loaded again when the screen opens: the player may have another club.
  const avatarPicture = drawnAvatar?.kitText === kitText ? drawnAvatar.picture : null;
  const [feedback, setFeedback] = useState<ActionFeedback | null>(null);
  const [hasFailed, setHasFailed] = useState(false);
  const [image, setImage] = useState<StoryImage | null>(null);
  const { link: inviteLink } = useInviteLink(inviteCode);
  const drawing: StoryDrawing = {
    backgroundUrl: getAvatar3dBackgroundImageUrl(avatar3dConfig),
    crestUrl: getImageUrl(profile.club?.logoUrl ?? null),
    texts: getStoryTexts({
      clubName: profile.club?.name ?? null,
      handle: OFFICIAL_INSTAGRAM_HANDLE,
      inviteLink,
      level: profile.level,
      name: profile.name,
      totalGoals: profile.totalGoals,
    }),
  };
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
          setImage({ file: new File([blob], STORY_FILE_NAME, { type: blob.type }), url: URL.createObjectURL(blob) });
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
    /** To draw the avatar with. Use `kitText` as the `key` of the picture, which is drawn only once. */
    clubKit,
    download: () => {
      if (image) {
        downloadImage(image);
      }
    },
    feedback,
    hasFailed,
    imageUrl: image?.url ?? null,
    /** The picture of the avatar is still missing: the screen has to render `Avatar3dPicture`. */
    isAvatarNeeded: !avatarPicture && !hasFailed,
    kitText,
    onAvatarDrawn: (picture: HTMLCanvasElement) => setDrawnAvatar({ kitText, picture }),
    onAvatarFailed: () => setHasFailed(true),
    retry: () => setHasFailed(false),
    share: async () => {
      if (!image) {
        return;
      }

      const { file } = image;
      setFeedback(null);
      setFeedback(await shareStory({
        canShareFiles: canShareToPhoneApps(file),
        download: () => downloadImage(image),
        share: () => navigator.share({ files: [file] }),
      }));
    },
  };
}
