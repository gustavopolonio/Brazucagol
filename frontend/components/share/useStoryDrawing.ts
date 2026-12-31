"use client";

import { getAvatar3dBackgroundImageUrl } from "@/components/avatar3d/avatar3dOptions";
import { useInviteLink } from "@/components/invite/useInvite";
import type { StoryPlayer } from "@/components/share/share-view";
import { getStoryTexts, type StoryDrawing } from "@/components/share/story-image";
import { getImageUrl } from "@/lib/image-url";
import { OFFICIAL_INSTAGRAM_HANDLE } from "@/lib/instagram";

/** What the image and the video show around the avatar. */
export function useStoryDrawing({ avatar3dConfig, inviteCode, profile }: StoryPlayer): StoryDrawing {
  const { link: inviteLink } = useInviteLink(inviteCode);

  return {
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
}
