import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";

import { createStoryFilm, loadStoryFilm } from "./story-film.ts";
import { FULL_VIDEO_SIZE, JUGGLE_LOOP_SECONDS, VIDEO_SECONDS } from "./story-video.ts";

const MIME_TYPE = "video/mp4;codecs=avc1.640028";
const FRAME_MILLISECONDS = 1000 / 30;
const AVATAR = { height: 810, width: 1080 } as HTMLCanvasElement;

type RecorderEvent = (event?: { data: Blob }) => void;

let recorders: FakeRecorder[] = [];
let isRecorderRefused = false;
/** The tracks that are still live. */
let liveTracks = new Set<object>();
let createdTrackCount = 0;
let canRequestFrames = true;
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
        stop: () => liveTracks.delete(track),
        ...(canRequestFrames && {
          requestFrame: () => {
            requestedFrames += 1;
          },
        }),
      };
      liveTracks.add(track);
      createdTrackCount += 1;

      return { getTracks: () => [track], getVideoTracks: () => [track] };
    },
    getContext: () => ({ canvas, drawImage: () => {}, setTransform: () => {} }),
    height: 10,
    width: 10,
  };

  return canvas as unknown as HTMLCanvasElement;
}

const isEmpty = ({ height, width }: HTMLCanvasElement) => height === 0 && width === 0;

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
      canvases.every(isEmpty) && recorders.every(({ state }) => state === "inactive") && liveTracks.size === 0,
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
  liveTracks = new Set();
  createdTrackCount = 0;
  canRequestFrames = true;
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
  assert.ok(refusedFilm.isReleased());
  isRecorderRefused = false;

  for (const breakRecorder of [(recorder: FakeRecorder) => recorder.onerror?.(), (recorder: FakeRecorder) => recorder.stop()]) {
    const { calls, isReleased, run } = createFilm();
    await run(3);
    breakRecorder(recorders.at(-1)!);
    await run(1);
    assert.deepEqual(calls, ["recorder"]);
    assert.ok(isReleased());
  }
});

test("a file in another format is not a video for Instagram", async () => {
  const { calls, run } = createFilm();
  await run(3);
  recorders[0].mimeType = "video/webm;codecs=vp9";
  await run(VIDEO_SECONDS);

  assert.deepEqual(calls, ["recorder"]);
});

test("a browser that chooses the pictures by itself also leaves no track live", async () => {
  canRequestFrames = false;
  const finishedFilm = createFilm();
  await finishedFilm.run(VIDEO_SECONDS + 2);
  assert.deepEqual(finishedFilm.calls, ["finished"]);
  assert.equal(createdTrackCount, 2);
  assert.ok(finishedFilm.isReleased());

  const cancelledFilm = createFilm();
  await cancelledFilm.run(3);
  // Only the stream that is recorded.
  assert.equal(liveTracks.size, 1);
  cancelledFilm.film.cancel();
  assert.ok(cancelledFilm.isReleased());

  isRecorderRefused = true;
  const refusedFilm = createFilm();
  await refusedFilm.run(1);
  assert.deepEqual(refusedFilm.calls, ["recorder"]);
  assert.ok(refusedFilm.isReleased());
});

test("nothing is drawn while the recorder starts", async () => {
  const { film, run } = createFilm();
  await run(0.3);
  const [recorder] = recorders;
  assert.equal(recorder, undefined);

  // The recorder is created with the last picture of the warm-up, and only answers after this.
  let now = 1_000;
  while (recorders.length === 0) {
    assert.equal(film.getClipSeconds(now), 0);
    film.addPicture(AVATAR);
    now += FRAME_MILLISECONDS;
  }

  assert.equal(film.getClipSeconds(now + 5_000), null);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(film.getClipSeconds(now + 6_000), 0);
  film.cancel();
});

function createLoadSettings(canvas: HTMLCanvasElement) {
  const layers = { background: createCanvas(), texts: createCanvas() };
  const calls: string[] = [];

  return {
    calls,
    layers,
    settings: {
      canvas,
      loadLayers: async () => layers,
      mimeType: MIME_TYPE,
      onFailure: (failure: string) => calls.push(failure),
      onFinish: () => calls.push("finished"),
      onProgress: () => {},
      size: FULL_VIDEO_SIZE,
    },
  };
}

test("a film that is cancelled while the layers load gives their memory back", async () => {
  const { calls, layers, settings } = createLoadSettings(createCanvas());
  let isCancelled = false;
  const loading = loadStoryFilm({ ...settings, isCancelled: () => isCancelled });
  isCancelled = true;

  assert.equal(await loading, null);
  assert.ok(isEmpty(layers.background) && isEmpty(layers.texts));
  assert.deepEqual(calls, []);

  const usedSettings = createLoadSettings(createCanvas());
  const film = await loadStoryFilm({ ...usedSettings.settings, isCancelled: () => false });
  assert.ok(film && !isEmpty(usedSettings.layers.background));
});

test("a browser that cannot draw the video gives the memory of the layers back", async () => {
  const canvas = { getContext: () => null, height: 10, width: 10 } as unknown as HTMLCanvasElement;
  const { layers, settings } = createLoadSettings(canvas);

  await assert.rejects(loadStoryFilm({ ...settings, isCancelled: () => false }), /cannot draw/);
  assert.ok([canvas, layers.background, layers.texts].every(isEmpty));
});
