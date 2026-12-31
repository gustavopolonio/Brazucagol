import { drawStoryAvatar, type StoryLayers } from "./story-image.ts";
import {
  getStoryVideoFileType,
  getVideoProgress,
  isPictureDue,
  isRecordingTooSlow,
  JUGGLE_LOOP_SECONDS,
  VIDEO_FRAMES_PER_SECOND,
  VIDEO_SECONDS,
  type StoryVideoFailure,
  type StoryVideoSize,
} from "./story-video.ts";

// The lights, the shadow and the textures are only ready after the first pictures.
const PICTURES_BEFORE_RECORDING = 12;
/** A recorder needs a moment to start. One that takes longer than this may be waiting for a picture. */
const LONGEST_START_MILLISECONDS = 1_000;

type StoryFilmSettings = {
  /** What is recorded. The film decides its size, and empties it at the end. */
  canvas: HTMLCanvasElement;
  layers: StoryLayers;
  mimeType: string;
  onFailure: (failure: StoryVideoFailure) => void;
  onFinish: (video: Blob) => void;
  /** From 0 to 100. */
  onProgress: (progress: number) => void;
  size: StoryVideoSize;
};

export type StoryFilm = {
  /** Records a picture of the avatar, on the background and below the texts. */
  addPicture: (avatar: HTMLCanvasElement) => void;
  /** Ends without a video. Nothing is called after it. */
  cancel: () => void;
  /** The moment of the juggling to draw now, or `null` when no picture is needed. `now` is in milliseconds. */
  getClipSeconds: (now: number) => number | null;
};

/** Each picture of the video is asked for, so that it always has the whole drawing. */
function captureCanvas(canvas: HTMLCanvasElement): { requestFrame: () => void; stream: MediaStream } {
  const stream = canvas.captureStream(0);
  const [track] = stream.getVideoTracks();

  if ("requestFrame" in track && typeof track.requestFrame === "function") {
    const canvasTrack = track as CanvasCaptureMediaStreamTrack;

    return { requestFrame: () => canvasTrack.requestFrame(), stream };
  }

  return { requestFrame: () => {}, stream: canvas.captureStream(VIDEO_FRAMES_PER_SECOND) };
}

/**
 * Records the Story as a video, without sound. A recorder follows the real time, so the pose of each picture does too: a
 * slow device gives fewer pictures, never a slower player. It ends once, with `onFinish` or with `onFailure`.
 */
export function createStoryFilm({
  canvas,
  layers,
  mimeType,
  onFailure,
  onFinish,
  onProgress,
  size,
}: StoryFilmSettings): StoryFilm {
  canvas.width = size.width;
  canvas.height = size.height;
  const context = canvas.getContext("2d", { alpha: false });

  if (!context) {
    throw new Error("The browser cannot draw the video");
  }

  let phase: "warming-up" | "starting" | "recording" | "saving" | "closed" = "warming-up";
  let capture: ReturnType<typeof captureCanvas> | null = null;
  let recorder: MediaRecorder | null = null;
  let chunks: Blob[] = [];
  let pictureCount = 0;
  let lastPictureAt = -Infinity;
  let startedAt: number | null = null;
  let seconds = 0;

  /** Some phones have little memory for canvases, and only give it back when the canvas has no size. */
  function close(): void {
    phase = "closed";

    if (recorder && recorder.state !== "inactive") {
      recorder.stop();
    }

    capture?.stream.getTracks().forEach((track) => track.stop());
    chunks = [];

    for (const usedCanvas of [canvas, layers.background, layers.texts]) {
      usedCanvas.width = 0;
      usedCanvas.height = 0;
    }
  }

  function fail(failure: StoryVideoFailure): void {
    if (phase !== "closed") {
      close();
      onFailure(failure);
    }
  }

  function saveVideo(recordedMimeType: string): void {
    const type = getStoryVideoFileType(recordedMimeType);
    const video = new Blob(chunks, { type: type ?? "" });

    // It also stops by itself, for example when the browser closes the encoder: that file would be cut.
    if (phase !== "saving" || !type || video.size === 0) {
      fail("recorder");
      return;
    }

    close();
    onFinish(video);
  }

  function startRecording(): void {
    phase = "starting";

    try {
      capture = captureCanvas(canvas);
      const newRecorder = new MediaRecorder(capture.stream, { mimeType, videoBitsPerSecond: size.bitsPerSecond });
      recorder = newRecorder;
      newRecorder.ondataavailable = ({ data }) => {
        if (phase !== "closed") {
          chunks.push(data);
        }
      };
      newRecorder.onerror = () => fail("recorder");
      newRecorder.onstart = () => {
        if (phase === "starting") {
          phase = "recording";
        }
      };
      newRecorder.onstop = () => {
        if (phase !== "closed") {
          saveVideo(newRecorder.mimeType || mimeType);
        }
      };
      newRecorder.start();
    } catch {
      fail("recorder");
    }
  }

  return {
    addPicture(avatar) {
      if (phase === "saving" || phase === "closed") {
        return;
      }

      capture?.requestFrame();
      context.setTransform(1, 0, 0, 1, 0, 0);
      context.drawImage(layers.background, 0, 0);
      drawStoryAvatar(context, avatar);
      context.setTransform(1, 0, 0, 1, 0, 0);
      context.drawImage(layers.texts, 0, 0);

      if (phase === "warming-up") {
        pictureCount += 1;

        if (pictureCount === PICTURES_BEFORE_RECORDING) {
          pictureCount = 0;
          startRecording();
        }
      } else if (phase === "recording") {
        pictureCount += 1;
        onProgress(getVideoProgress(seconds));

        if (isRecordingTooSlow(pictureCount, seconds, size)) {
          fail("slow");
        }
      }
    },
    cancel() {
      if (phase !== "closed") {
        close();
      }
    },
    getClipSeconds(now) {
      if (phase === "saving" || phase === "closed" || !isPictureDue(now - lastPictureAt)) {
        return null;
      }

      // The pictures of this moment could be in the video, which would then start with a player who does not move.
      if (phase === "starting" && now - lastPictureAt < LONGEST_START_MILLISECONDS) {
        return null;
      }

      lastPictureAt = now;

      if (phase !== "recording") {
        return 0;
      }

      startedAt ??= now;
      seconds = (now - startedAt) / 1000;

      if (seconds >= VIDEO_SECONDS) {
        phase = "saving";
        recorder?.stop();

        return null;
      }

      return seconds % JUGGLE_LOOP_SECONDS;
    },
  };
}
