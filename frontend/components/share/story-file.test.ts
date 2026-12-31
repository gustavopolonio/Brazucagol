import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";

import { shareStoryFile, type StoryFile } from "./story-file.ts";

const VIDEO: StoryFile = { file: new File(["video"], "brazucagol-story.mp4", { type: "video/mp4" }), url: "blob:video" };

let downloads: string[] = [];

function refuseToShare(duringShare: () => void = () => {}): void {
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: {
      canShare: () => true,
      share: async () => {
        duringShare();
        throw new DOMException("Refused", "NotAllowedError");
      },
    },
  });
}

beforeEach(() => {
  downloads = [];
  Object.assign(globalThis, {
    document: {
      createElement: () => {
        const anchor = { click: () => downloads.push(`${anchor.download} ${anchor.href}`), download: "", href: "" };

        return anchor;
      },
    },
    window: { matchMedia: () => ({ matches: true }) },
  });
});

test("a file that the phone refuses to share is downloaded", async () => {
  refuseToShare();
  const feedback = await shareStoryFile(VIDEO, "video");

  assert.deepEqual(downloads, ["brazucagol-story.mp4 blob:video"]);
  assert.match(feedback?.text ?? "", /Vídeo baixado/);
});

test("a file that was replaced while the share sheet was open is not downloaded: its address is gone", async () => {
  let isCurrent = true;
  refuseToShare(() => {
    isCurrent = false;
  });

  assert.equal(await shareStoryFile(VIDEO, "video", () => isCurrent), null);
  assert.deepEqual(downloads, []);
});
