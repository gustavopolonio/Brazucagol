import type { ActionFeedback } from "@/lib/transfer-messages";

import { shareStory, type StoryMedia } from "./share-view.ts";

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

/**
 * `isCurrent` tells if the screen still has this file: the player can replace it while the share sheet is open, and then
 * there is nothing to download nor to say about it.
 */
export async function shareStoryFile(
  storyFile: StoryFile,
  media: StoryMedia,
  isCurrent: () => boolean = () => true,
): Promise<ActionFeedback | null> {
  const { file } = storyFile;
  const feedback = await shareStory({
    canShareFiles: canShareToPhoneApps(file),
    download: () => {
      if (isCurrent()) {
        downloadStoryFile(storyFile);
      }
    },
    media,
    share: () => navigator.share({ files: [file] }),
  });

  return isCurrent() ? feedback : null;
}
