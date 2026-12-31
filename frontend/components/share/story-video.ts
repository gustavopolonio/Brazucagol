import type { StoryFile } from "@/components/share/story-file";
import type { Avatar3dQuality } from "@/stores/avatar3dQualityStore";

/** Both are 9:16, the proportion of a Story. */
export type StoryVideoSize = {
  bitsPerSecond: number;
  height: number;
  /** With fewer pictures per second than this, the video is not worth to be posted. */
  minFramesPerSecond: number;
  width: number;
};

export const FULL_VIDEO_SIZE: StoryVideoSize = {
  bitsPerSecond: 8_000_000,
  height: 1920,
  minFramesPerSecond: 20,
  width: 1080,
};
export const SMALL_VIDEO_SIZE: StoryVideoSize = {
  bitsPerSecond: 5_000_000,
  height: 1280,
  minFramesPerSecond: 12,
  width: 720,
};

export const VIDEO_FRAMES_PER_SECOND = 30;
/** The juggling clips (avatar-source/README-juggle.md). The video ends as it starts, because it has whole loops. */
export const JUGGLE_LOOP_SECONDS = 3.6;
export const VIDEO_SECONDS = JUGGLE_LOOP_SECONDS * 2;

const VIDEO_FILE_TYPE = "video/mp4";
// Milliseconds. The refreshes of a screen are never exactly on time.
const FRAME_TIME_TOLERANCE = 4;
/** Before this, one slow picture would decide. */
const SECONDS_BEFORE_SPEED_CHECK = 1.5;

/**
 * H.264 in the profiles high, main and baseline, all of level 4.0: the lowest one with 1080x1920 at 30 pictures per second.
 * The last one leaves the profile and the level to the browser. The codec is always asked for: with only "video/mp4" the
 * browser may save another one in the file.
 */
const VIDEO_MIME_TYPES = ["avc1.640028", "avc1.4D0028", "avc1.42E028", "avc1"].map(
  (codec) => `${VIDEO_FILE_TYPE};codecs=${codec}`,
);

/** How this browser can record a video that Instagram accepts, or `null`. Without `MediaRecorder`, there is nothing to ask. */
export function getStoryVideoMimeType(isTypeSupported: ((mimeType: string) => boolean) | null): string | null {
  return (isTypeSupported && VIDEO_MIME_TYPES.find((mimeType) => isTypeSupported(mimeType))) || null;
}

/** The type of the file, without the codecs: the share sheet of some browsers refuses a type with them. */
export function getStoryVideoFileType(recordedMimeType: string): string | null {
  return recordedMimeType.startsWith(VIDEO_FILE_TYPE) ? VIDEO_FILE_TYPE : null;
}

/** A screen refreshes 60 times per second or more, and the video needs only 30 pictures. */
export function isPictureDue(millisecondsSinceLastPicture: number): boolean {
  return millisecondsSinceLastPicture >= 1000 / VIDEO_FRAMES_PER_SECOND - FRAME_TIME_TOLERANCE;
}

export function isRecordingTooSlow(pictureCount: number, seconds: number, { minFramesPerSecond }: StoryVideoSize): boolean {
  return seconds >= SECONDS_BEFORE_SPEED_CHECK && pictureCount / seconds < minFramesPerSecond;
}

/** From 0 to 100. */
export function getVideoProgress(seconds: number): number {
  return Math.min(100, Math.max(0, Math.round((seconds / VIDEO_SECONDS) * 100)));
}

export type StoryVideoFailure = "avatar" | "graphics" | "recorder" | "slow" | "story" | "timeout";

const FAILURE_TEXTS: Record<StoryVideoFailure, string> = {
  avatar: "Não foi possível desenhar o seu jogador. Confira a sua internet e tente de novo.",
  graphics: "O aparelho parou de desenhar o seu jogador no meio da gravação. Feche outros aplicativos e tente de novo.",
  recorder: "Este aparelho não conseguiu gravar o vídeo.",
  slow: "Este aparelho está lento demais para gravar o vídeo agora. Feche outros aplicativos e tente de novo.",
  story: "Não foi possível montar o fundo do vídeo. Confira a sua internet e tente de novo.",
  timeout: "O vídeo demorou demais para ficar pronto. Confira a sua internet e tente de novo.",
};

export function getStoryVideoFailureText(failure: StoryVideoFailure): string {
  return `${FAILURE_TEXTS[failure]} Se preferir, poste a imagem.`;
}

export const UNSUPPORTED_VIDEO_TEXT =
  "Este navegador não grava vídeo em MP4 (H.264), o formato que o Instagram aceita. Poste a imagem, ou abra esta página no Chrome ou no Safari atualizado.";

const INTERRUPTED_NOTICE = "Você saiu desta tela, então a gravação recomeçou.";
const SMALLER_SIZE_NOTICES: Partial<Record<StoryVideoFailure, string>> = {
  recorder: "Este aparelho não gravou no tamanho maior, então a gravação recomeçou em um tamanho menor.",
  slow: "A gravação ficou lenta neste aparelho, então ela recomeçou em um tamanho menor.",
};

/** One recording, from its start. Another `id` is another recording. */
export type StoryVideoAttempt = { id: number; quality: Avatar3dQuality; size: StoryVideoSize };

export type StoryVideoState =
  | { status: "idle" }
  | {
    attempt: StoryVideoAttempt;
    /** The browser stops to draw a page that is not on the screen: the recording starts again when the player is back. */
    isPageHidden: boolean;
    notice: string | null;
    status: "recording";
  }
  | { status: "ready"; video: StoryFile }
  | { failure: StoryVideoFailure; status: "failed" };

export type StoryVideoEvent =
  | { quality: Avatar3dQuality; type: "start" }
  | { type: "cancel" }
  /** The player left the screen: nothing is kept. */
  | { type: "left" }
  | { type: "page-hidden" }
  | { type: "page-shown" }
  | { failure: StoryVideoFailure; type: "failed" }
  | { type: "finished"; video: StoryFile };

/** A weak device starts with the smaller size. */
function createAttempt(id: number, quality: Avatar3dQuality): StoryVideoAttempt {
  return { id, quality, size: quality === "low" ? SMALL_VIDEO_SIZE : FULL_VIDEO_SIZE };
}

export function getNextVideoState(state: StoryVideoState, event: StoryVideoEvent): StoryVideoState {
  if (event.type === "start") {
    return { attempt: createAttempt(1, event.quality), isPageHidden: false, notice: null, status: "recording" };
  }

  if (event.type === "left") {
    return { status: "idle" };
  }

  // The browser could not play its own video: nobody should post it.
  if (state.status === "ready" && event.type === "failed") {
    return { failure: event.failure, status: "failed" };
  }

  // The other events are about a recording. One that arrives after its end changes nothing.
  if (state.status !== "recording") {
    return state;
  }

  const { attempt, isPageHidden } = state;

  switch (event.type) {
  case "cancel":
    return { status: "idle" };

  case "page-hidden":
    return { ...state, isPageHidden: true, notice: INTERRUPTED_NOTICE };

  case "page-shown":
    return isPageHidden
      ? { ...state, attempt: { ...attempt, id: attempt.id + 1 }, isPageHidden: false }
      : state;

  case "finished":
    return { status: "ready", video: event.video };

  case "failed": {
    // It starts again anyway when the player is back.
    if (isPageHidden) {
      return state;
    }

    const notice = attempt.size === FULL_VIDEO_SIZE ? SMALLER_SIZE_NOTICES[event.failure] : undefined;

    return notice
      ? { ...state, attempt: createAttempt(attempt.id + 1, "low"), notice }
      : { failure: event.failure, status: "failed" };
  }
  }
}
