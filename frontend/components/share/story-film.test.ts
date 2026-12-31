import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";

import { createStoryFilm } from "./story-film.ts";
import { FULL_VIDEO_SIZE, JUGGLE_LOOP_SECONDS, VIDEO_SECONDS } from "./story-video.ts";

const MIME_TYPE = "video/mp4;codecs=avc1.640028";
const FRAME_MILLISECONDS = 1000 / 30;
const AVATAR = { height: 810, width: 1080 } as HTMLCanvasElement;

type RecorderEvent = (event?: { data: Blob }) => void;

let recorders: FakeRecorder[] = [];
let isRecorderRefused = false;
let stoppedTracks = 0;
let requestedFrames = 0;

/** Answers later, as the one of a browser. */
class FakeRecorder {
  mimeType: string;
  onstart: RecorderEvent | null = null;
  ondataavailable: RecorderEvent | null = null;
  onerror: RecorderEvent | null = null;
  onstop: RecorderEvent | null = null;
  state = "inactive";

  constructor(_stream: MediaStream, { mimeType }: { mimeType: string }) {
    if (isRecorderRefused) {
      throw new DOMException("Refused", "NotSupportedError");
    }

    this.mimeType = mimeType;
    recorders.push(this);
  }

  start(): void {
    this.state = "recording";
    queueMicrotask(() => this.onstart?.());
  }

  stop(): void {
    this.state = "inactive";
    queueMicrotask(() => {
      this.ondataavailable?.({ data: new Blob(["video"]) });
      this.onstop?.();
    });
  }
}

function createCanvas(): HTMLCanvasElement {
  const canvas = {
    captureStream: () => {
      const track = {
        requestFrame: () => {
          requestedFrames += 1;
        },
        stop: () => {
          stoppedTracks += 1;
        },
      };

      return { getTracks: () => [track], getVideoTracks: () => [track] };
    },
    getContext: () => ({ canvas, drawImage: () => {}, setTransform: () => {} }),
    height: 10,
    width: 10,
  };

  return canvas as unknown as HTMLCanvasElement;
}

function createFilm() {
  const canvases = [createCanvas(), createCanvas(), createCanvas()];
  const calls: string[] = [];
  const videos: Blob[] = [];
  const poses: number[] = [];
  let now = 0;
  const film = createStoryFilm({
    canvas: canvases[0],
    layers: { background: canvases[1], texts: canvases[2] },
    mimeType: MIME_TYPE,
    onFailure: (failure) => calls.push(failure),
    onFinish: (video) => {
      calls.push("finished");
      videos.push(video);
    },
    onProgress: () => {},
    size: FULL_VIDEO_SIZE,
  });

  return {
    calls,
    film,
    /** Everything that the film used was given back. */
    isReleased: () =>
      canvases.every(({ height, width }) => height === 0 && width === 0) &&
      recorders.every(({ state }) => state === "inactive") &&
      stoppedTracks === recorders.length,
    poses,
    async run(seconds: number, frameMilliseconds = FRAME_MILLISECONDS) {
      for (const end = now + seconds * 1000; now < end; now += frameMilliseconds) {
        const pose = film.getClipSeconds(now);

        if (pose !== null) {
          poses.push(pose);
          film.addPicture(AVATAR);
        }

        // The recorder answers between two pictures.
        await new Promise((resolve) => setImmediate(resolve));
      }
    },
    videos,
  };
}

beforeEach(() => {
  recorders = [];
  isRecorderRefused = false;
  stoppedTracks = 0;
  requestedFrames = 0;
  globalThis.MediaRecorder = FakeRecorder as unknown as typeof MediaRecorder;
});

test("records two loops with the poses of the real time, and gives one MP4", async () => {
  const { calls, isReleased, poses, run, videos } = createFilm();
  await run(VIDEO_SECONDS + 2);

  assert.deepEqual(calls, ["finished"]);
  assert.equal(videos[0].type, "video/mp4");
  assert.ok(videos[0].size > 0);
  assert.ok(isReleased());
  // The pictures before the recording are not in the video.
  assert.ok(Math.abs(requestedFrames - VIDEO_SECONDS * 30) <= 2);
  assert.ok(poses.every((pose) => pose >= 0 && pose < JUGGLE_LOOP_SECONDS));
  assert.equal(poses.filter((pose, index) => index > 0 && pose < poses[index - 1]).length, 1);
});

test("a cancelled film leaves nothing behind and says nothing, also when the recorder answers later", async () => {
  const { calls, film, isReleased, run } = createFilm();
  await run(3);
  film.cancel();
  film.cancel();
  await run(1);

  assert.deepEqual(calls, []);
  assert.ok(isReleased());
});

test("few pictures per second end the recording", async () => {
  const { calls, isReleased, run } = createFilm();
  await run(10, 100);

  assert.deepEqual(calls, ["slow"]);
  assert.ok(isReleased());
});

test("a recorder that is refused, that fails or that stops by itself never gives a file", async () => {
  isRecorderRefused = true;
  const refusedFilm = createFilm();
  await refusedFilm.run(1);
  assert.deepEqual(refusedFilm.calls, ["recorder"]);
  isRecorderRefused = false;

  for (const breakRecorder of [(recorder: FakeRecorder) => recorder.onerror?.(), (recorder: FakeRecorder) => recorder.stop()]) {
    const { calls, run } = createFilm();
    await run(3);
    breakRecorder(recorders.at(-1)!);
    await run(1);
    assert.deepEqual(calls, ["recorder"]);
  }
});

test("a file in another format is not a video for Instagram", async () => {
  const { calls, run } = createFilm();
  await run(3);
  recorders[0].mimeType = "video/webm;codecs=vp9";
  await run(VIDEO_SECONDS);

  assert.deepEqual(calls, ["recorder"]);
});
