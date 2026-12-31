import type { StoryFile } from "./story-file.ts";
import { getNextVideoState, type StoryVideoEvent, type StoryVideoState } from "./story-video.ts";

/**
 * Keeps the state of the video. It is the only place that revokes the address of a video: when another state takes its
 * place, and at once when a video arrives too late to be used.
 */
export function createStoryVideoStore(revokeUrl: (url: string) => void = (url) => URL.revokeObjectURL(url)) {
  let state: StoryVideoState = { status: "idle" };
  const listeners = new Set<() => void>();

  const getVideo = (): StoryFile | null => (state.status === "ready" ? state.video : null);

  return {
    dispatch(event: StoryVideoEvent): void {
      const previousVideo = getVideo();
      state = getNextVideoState(state, event);
      const video = getVideo();

      if (previousVideo && previousVideo !== video) {
        revokeUrl(previousVideo.url);
      }

      if (event.type === "finished" && event.video !== video) {
        revokeUrl(event.video.url);
      }

      listeners.forEach((listener) => listener());
    },
    getState: () => state,
    /** The address of a video only works while this is true. */
    hasVideo: (video: StoryFile) => getVideo() === video,
    subscribe(listener: () => void): () => void {
      listeners.add(listener);

      return () => {
        listeners.delete(listener);
      };
    },
  };
}
