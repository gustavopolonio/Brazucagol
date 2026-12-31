import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import type { AdminShareClaim, AdminShareClaimsApi } from "../../../lib/admin-share-claims-api.ts";
import { ApiError } from "../../../lib/api-client.ts";
import { registerComponentLoader } from "../../../lib/component-test-loader.ts";
import type { ActionFeedback } from "../../../lib/transfer-messages.ts";
import type { AdminListState } from "../useAdminList.ts";

type TestGlobal = {
  testClaimsApi: Partial<AdminShareClaimsApi>;
  testConfirmations: Record<string, { message: string; onConfirm: () => void }>;
  testListState: Partial<AdminListState<AdminShareClaim>>;
  testRun: (actionId: string, action: () => Promise<ActionFeedback>) => void;
  testRunningActionId: string | null;
};

const testGlobal = globalThis as unknown as TestGlobal;

// The screen is the real one, without the requests and without the modal, which needs a browser.
registerComponentLoader({
  "@/components/admin/share-claims/admin-share-claims-data": `
    export const mockAdminShareClaimsApi = {
      approveShareClaim: (...values) => globalThis.testClaimsApi.approveShareClaim(...values),
      getPendingShareClaims: () => {},
      rejectShareClaim: (...values) => globalThis.testClaimsApi.rejectShareClaim(...values),
    };
  `,
  "@/components/admin/useAdminList": `
    export const useAdminList = () => ({
      hasMore: false,
      isLoadingMore: false,
      isOutdated: false,
      list: { items: [], status: "ready" },
      refresh: async () => {},
      reload: () => {},
      showMore: () => {},
      ...globalThis.testListState,
    });
  `,
  "@/components/session/useServerAction": `
    export const useServerAction = () => ({
      feedback: null,
      run: globalThis.testRun,
      runningActionId: globalThis.testRunningActionId,
    });
  `,
  "@/components/ui/ConfirmationModal": `
    export const ConfirmationModal = ({ children, confirmLabel, message, onConfirm }) => {
      globalThis.testConfirmations[confirmLabel] = { message, onConfirm };
      return children ?? null;
    };
  `,
});
const { RejectShareClaimModal } = await import("./RejectShareClaimModal.tsx");
const { ShareClaims } = await import("./ShareClaims.tsx");
const { useAdminShareClaims } = await import("./useAdminShareClaims.ts");

const CLAIM: AdminShareClaim = {
  createdAt: "2026-12-29T01:30:00.000Z",
  id: "claim-id",
  instagramHandle: "craque.10",
  player: { id: "player-id", isDeleted: false, name: "Craque <b>" },
  rejectReason: null,
  reviewedAt: null,
  status: "pending",
};

let startedActions: Promise<ActionFeedback>[];

beforeEach(() => {
  startedActions = [];
  testGlobal.testClaimsApi = {};
  testGlobal.testConfirmations = {};
  testGlobal.testListState = {};
  testGlobal.testRun = (_actionId, action) => startedActions.push(action());
  testGlobal.testRunningActionId = null;
});

const renderScreen = () => renderToStaticMarkup(createElement(ShareClaims));

function renderClaims(...items: AdminShareClaim[]): string {
  testGlobal.testListState = { ...testGlobal.testListState, list: { items, status: "ready" } };

  return renderScreen();
}

/** The hook of the screen, whose actions can be called after the render. */
function renderActions(): ReturnType<typeof useAdminShareClaims> {
  const hookResults: ReturnType<typeof useAdminShareClaims>[] = [];

  function ActionsReader() {
    hookResults.push(useAdminShareClaims());

    return null;
  }

  renderToStaticMarkup(createElement(ActionsReader));

  return hookResults[0];
}

test("says that it is loading, empty, or that it failed", () => {
  assert.match(renderClaims(), /Nenhum compartilhamento para conferir\./);

  testGlobal.testListState = { list: { status: "loading" } };
  assert.match(renderScreen(), /Carregando\.\.\./);

  testGlobal.testListState = { list: { failure: { isSessionRefused: false, message: "Falhou." }, status: "failed" } };
  assert.match(renderScreen(), /Falhou\..*Tentar novamente/);
});

test("shows the player, the profile to open and when it was sent, with the two actions", () => {
  const html = renderClaims(CLAIM);

  assert.match(html, /Craque &lt;b&gt;.*href="https:\/\/www\.instagram\.com\/craque\.10\/"[^>]*>@craque\.10</);
  assert.match(html, /Enviado em 28\/12\/2026, 22:30 \(Brasília\).*>Aprovar<.*>Recusar</);
  assert.doesNotMatch(html, /disabled=""/);
});

test("the claim of a deleted player has no profile to open, and can only be rejected", () => {
  const html = renderClaims({
    ...CLAIM,
    instagramHandle: "del-3qk9z",
    player: { ...CLAIM.player, isDeleted: true, name: "Jogador aposentado" },
  });

  assert.match(html, /Jogador aposentado.*@del-3qk9z/);
  assert.doesNotMatch(html, /<a |href=|instagram\.com/);
  assert.match(html, /jogador foi apagado/);
  assert.match(html, /<button[^>]* disabled=""[^>]*>Aprovar</);
  assert.doesNotMatch(html, /<button[^>]* disabled=""[^>]*>Recusar</);
});

test("every button waits while a request runs", () => {
  testGlobal.testListState = { hasMore: true };
  testGlobal.testRunningActionId = "approveShareClaim:claim-id";
  const html = renderClaims(CLAIM, { ...CLAIM, id: "other-id" });

  assert.equal(html.match(/<button/g)?.length, 5);
  assert.equal(html.match(/<button[^>]* disabled=""/g)?.length, 5);
});

test("a claim is approved only after the confirmation", async () => {
  const approvedIds: string[] = [];
  testGlobal.testClaimsApi.approveShareClaim = async (claimId) => {
    approvedIds.push(claimId);

    return { isRepeated: approvedIds.length > 1 };
  };
  renderClaims(CLAIM);
  const { message, onConfirm } = testGlobal.testConfirmations.Aprovar;

  assert.match(message, /1 VIP de 24 horas.*não dá para desfazer/);
  assert.deepEqual(approvedIds, []);

  onConfirm();
  onConfirm();
  assert.deepEqual(await startedActions[0], {
    text: "Compartilhamento aprovado: Craque <b> recebeu 1 VIP de 24 horas.",
    tone: "success",
  });
  assert.match((await startedActions[1]).text, /já tinha sido aprovado, então nada foi entregue de novo/);
  assert.deepEqual(approvedIds, ["claim-id", "claim-id"]);
});

test("a rejection needs a reason, which the player reads", () => {
  const reasons: string[] = [];
  const html = renderToStaticMarkup(
    createElement(RejectShareClaimModal, { claim: CLAIM, onCancel: () => {}, onConfirm: (reason) => reasons.push(reason) }),
  );

  assert.match(html, /Motivo<\/label><input[^>]*required=""/);
  assert.match(html, /maxLength="300"/i);
  assert.match(html, /O jogador lê este motivo/);
  testGlobal.testConfirmations.Recusar.onConfirm();
  assert.deepEqual(reasons, []);
});

test("sends the reason, and says why the server refused", async () => {
  const requests: unknown[] = [];
  testGlobal.testClaimsApi.rejectShareClaim = async (...values) => void requests.push(values);
  testGlobal.testClaimsApi.approveShareClaim = async () => {
    throw new ApiError({ responseBody: { error: "share_reward_item_missing" }, serverMessage: null, status: 409 });
  };
  const { approveShareClaim, rejectShareClaim } = renderActions();

  rejectShareClaim(CLAIM, "Perfil fechado");
  assert.equal((await startedActions[0]).tone, "success");
  assert.deepEqual(requests, [["claim-id", "Perfil fechado"]]);

  approveShareClaim(CLAIM);
  assert.deepEqual((await startedActions[1]).tone, "error");
  assert.match((await startedActions[1]).text, /loja não tem o VIP de 24 horas/);
});
