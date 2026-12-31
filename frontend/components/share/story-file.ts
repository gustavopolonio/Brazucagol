import { shareStory, type StoryMedia } from "@/components/share/share-view";
import type { ActionFeedback } from "@/lib/transfer-messages";

/** A file that the browser made, with the address that shows and downloads it. */
export type StoryFile = { file: File; url: string };

export function createStoryFile(content: Blob, fileName: string): StoryFile {
  return { file: new File([content], fileName, { type: content.type }), url: URL.createObjectURL(content) };
}

/** A computer can also share a file, but not to Instagram: there the file is always downloaded. */
function canShareToPhoneApps(file: File): boolean {
  return window.matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] }) === true;
}

export function downloadStoryFile({ file, url }: StoryFile): void {
  const anchor = document.createElement("a");
  anchor.download = file.name;
  anchor.href = url;
  anchor.click();
}

export function shareStoryFile(storyFile: StoryFile, media: StoryMedia): Promise<ActionFeedback | null> {
  const { file } = storyFile;

  return shareStory({
    canShareFiles: canShareToPhoneApps(file),
    download: () => downloadStoryFile(storyFile),
    media,
    share: () => navigator.share({ files: [file] }),
  });
}
