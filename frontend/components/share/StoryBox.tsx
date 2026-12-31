"use client";

import { StoryImageBox } from "@/components/share/StoryImageBox";
import { StoryVideoBox } from "@/components/share/StoryVideoBox";
import type { StoryPlayer } from "@/components/share/share-view";
import { useStoryVideo } from "@/components/share/useStoryVideo";
import { Tabs, type TabItem } from "@/components/ui/Tabs";

type StoryTab = "image" | "video";

/** The Story as an image or as a video. A video that is ready stays when the player looks at the image. */
export function StoryBox({ player }: Readonly<{ player: StoryPlayer }>) {
  const storyVideo = useStoryVideo();
  const tabs: TabItem<StoryTab>[] = [
    { content: <StoryImageBox player={player} />, label: "Imagem", value: "image" },
    { content: <StoryVideoBox player={player} storyVideo={storyVideo} />, label: "Vídeo", value: "video" },
  ];

  return <Tabs defaultValue="image" onSelectedValueChange={storyVideo.cancel} tabs={tabs} />;
}
