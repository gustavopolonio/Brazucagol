import assert from "node:assert/strict";
import { test } from "node:test";

import type { ShareClaim } from "../../lib/share-claims-api.ts";
import { DEFAULT_AVATAR_3D_CONFIG } from "../avatar3d/avatar3dConfig.ts";
import {
  getInstagramHandleError,
  getShareClaimView,
  getStoryPlayer,
  shareStory,
  type StoryMedia,
} from "./share-view.ts";

const CLAIM: ShareClaim = {
  createdAt: "2026-12-30T18:00:00.000Z",
  id: "claim-id",
  instagramHandle: "craque",
  rejectReason: null,
  reviewedAt: null,
  status: "pending",
};
const PROFILE = { club: null, level: { id: 3, name: null }, name: "Craque", totalGoals: 12 };
const READY_SOURCES: Parameters<typeof getStoryPlayer>[0] = {
  avatar: { avatar3dConfig: DEFAULT_AVATAR_3D_CONFIG, failure: null, isLoaded: true },
  invite: { data: { code: "23456789ABCD", invitedCount: 0, maxRewards: 10, rewardedCount: 0 }, status: "ready" },
  playerProfile: { failure: null, profile: PROFILE },
};
const FAILURE = { isSessionRefused: false, message: "Falhou." };

test("the image waits for the avatar, the profile and the invite", () => {
  assert.deepEqual(getStoryPlayer(READY_SOURCES), {
    data: { avatar3dConfig: DEFAULT_AVATAR_3D_CONFIG, inviteCode: "23456789ABCD", profile: PROFILE },
    status: "ready",
  });

  const missingSources: Partial<typeof READY_SOURCES>[] = [
    { avatar: { ...READY_SOURCES.avatar, isLoaded: false } },
    { invite: { status: "loading" } },
    { playerProfile: { failure: null, profile: null } },
  ];

  for (const missingSource of missingSources) {
    assert.deepEqual(getStoryPlayer({ ...READY_SOURCES, ...missingSource }), { status: "loading" });
  }
});

test("a failure is shown only while what failed is missing", () => {
  const failedSources: Partial<typeof READY_SOURCES>[] = [
    { avatar: { ...READY_SOURCES.avatar, failure: FAILURE, isLoaded: false } },
    { invite: { failure: FAILURE, status: "failed" } },
    { playerProfile: { failure: FAILURE, profile: null } },
  ];

  for (const failedSource of failedSources) {
    assert.deepEqual(getStoryPlayer({ ...READY_SOURCES, ...failedSource }), { failure: FAILURE, status: "failed" });
  }

  // The last known profile is still good for the image.
  assert.equal(getStoryPlayer({ ...READY_SOURCES, playerProfile: { failure: FAILURE, profile: PROFILE } }).status, "ready");
});

async function runShare(canShareFiles: boolean, error?: Error, media: StoryMedia = "image") {
  const calls: string[] = [];
  const feedback = await shareStory({
    canShareFiles,
    download: () => calls.push("download"),
    media,
    share: async () => {
      calls.push("share");

      if (error) {
        throw error;
      }
    },
  });

  return { calls, feedback };
}

test("shares the image when the device can, or else downloads it", async () => {
  assert.deepEqual(await runShare(true), { calls: ["share"], feedback: null });

  const { calls, feedback } = await runShare(false);
  assert.deepEqual(calls, ["download"]);
  assert.match(feedback?.text ?? "", /Imagem baixada/);

  const { feedback: videoFeedback } = await runShare(false, undefined, "video");
  assert.match(videoFeedback?.text ?? "", /Vídeo baixado/);
});

test("a player who gives up of sharing gets no download, but a browser that refuses does", async () => {
  assert.deepEqual(await runShare(true, new DOMException("Cancelled", "AbortError")), { calls: ["share"], feedback: null });

  const { calls, feedback } = await runShare(true, new DOMException("Refused", "NotAllowedError"));
  assert.deepEqual(calls, ["share", "download"]);
  assert.equal(feedback?.tone, "success");
});

test("says what is wrong with the @", () => {
  assert.equal(getInstagramHandleError(" @craque.10 "), undefined);
  assert.match(getInstagramHandleError(" @ ") ?? "", /Escreva o @/);
  assert.match(getInstagramHandleError("joão") ?? "", /não existe/);
});

test("the player can send a claim at first and after a rejection, and never after the reward", () => {
  assert.deepEqual(getShareClaimView(null), { canSend: true, text: null, title: null });

  const pendingView = getShareClaimView(CLAIM);
  assert.equal(pendingView.canSend, false);
  assert.match(pendingView.text ?? "", /@craque.*vai conferir/);

  const approvedView = getShareClaimView({ ...CLAIM, status: "approved" });
  assert.equal(approvedView.canSend, false);
  assert.match(approvedView.text ?? "", /ganhou 1 VIP de 24 horas/);

  const rejectedView = getShareClaimView({ ...CLAIM, rejectReason: "Perfil fechado", status: "rejected" });
  assert.equal(rejectedView.canSend, true);
  assert.match(rejectedView.text ?? "", /@craque foi recusado\. Motivo: Perfil fechado/);
});
