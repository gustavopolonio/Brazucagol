"use client";

import { useEffect, useReducer, useState, useSyncExternalStore } from "react";

import { STORY_VIDEO_FILE_NAME } from "@/components/share/share-view";
import { createStoryFile, downloadStoryFile, shareStoryFile } from "@/components/share/story-file";
import { getNextVideoState, getStoryVideoMimeType, type StoryVideoFailure } from "@/components/share/story-video";
import type { ActionFeedback } from "@/lib/transfer-messages";
import { useAvatar3dQualityStore } from "@/stores/avatar3dQualityStore";

function subscribeToNothing() {
  return () => {};
}

function getMimeTypeOfBrowser(): string | null {
  const canRecordCanvas = typeof MediaRecorder === "function" && "captureStream" in HTMLCanvasElement.prototype;

  return getStoryVideoMimeType(canRecordCanvas ? (mimeType) => MediaRecorder.isTypeSupported(mimeType) : null);
}

/** The video is only recorded when the player asks. The screen records it with `StoryVideoRecorder`, and says how it ended. */
export function useStoryVideo() {
  const [state, dispatch] = useReducer(getNextVideoState, { status: "idle" });
  const [feedback, setFeedback] = useState<ActionFeedback | null>(null);
  // `undefined` on the server, which does not know the browser.
  const mimeType = useSyncExternalStore(subscribeToNothing, getMimeTypeOfBrowser, () => undefined);
  const isRecording = state.status === "recording";
  const video = state.status === "ready" ? state.video : null;

  useEffect(() => {
    if (!isRecording) {
      return;
    }

    const handleVisibilityChange = () => dispatch({ type: document.hidden ? "page-hidden" : "page-shown" });
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => document.removeEventListener("visibilitychange", handleVisibilityChange);
  }, [isRecording]);

  useEffect(() => () => {
    if (video) {
      URL.revokeObjectURL(video.url);
    }
  }, [video]);

  return {
    /** Only stops a recording: a video that is ready stays. */
    cancel: () => dispatch({ type: "cancel" }),
    download: () => {
      if (video) {
        downloadStoryFile(video);
      }
    },
    fail: (failure: StoryVideoFailure) => dispatch({ failure, type: "failed" }),
    feedback,
    finish: (content: Blob) => dispatch({ type: "finished", video: createStoryFile(content, STORY_VIDEO_FILE_NAME) }),
    mimeType,
    share: async () => {
      if (video) {
        setFeedback(null);
        setFeedback(await shareStoryFile(video, "video"));
      }
    },
    start: () => {
      setFeedback(null);
      dispatch({ quality: useAvatar3dQualityStore.getState().quality, type: "start" });
    },
    state,
  };
}
