import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { registerComponentLoader } from "../../lib/component-test-loader.ts";
import type { ServerData } from "../../lib/server-list.ts";
import type { ShareClaim } from "../../lib/share-claims-api.ts";
import type { StoryPlayer } from "./share-view.ts";

type TestGlobal = {
  testClaim: { content: ServerData<ShareClaim | null>; feedback?: { text: string; tone: string }; isSending?: boolean };
  testImage: { hasFailed?: boolean; imageUrl?: string | null; isAvatarNeeded?: boolean };
  testStory: ServerData<StoryPlayer>;
};

const testGlobal = globalThis as unknown as TestGlobal;

// The page is the real one, without the requests and without what draws the image, which needs a browser.
registerComponentLoader({
  "@/components/share/useShareClaim": `
    export const useShareClaim = () => ({
      feedback: null, isSending: false, reload: () => {}, send: () => {}, ...globalThis.testClaim,
    });
  `,
  "@/components/share/useStoryImage": `
    export const useStoryImage = () => ({
      download: () => {}, feedback: null, hasFailed: false, imageUrl: null, isAvatarNeeded: false,
      onAvatarDrawn: () => {}, onAvatarFailed: () => {}, retry: () => {}, share: () => {}, ...globalThis.testImage,
    });
  `,
  "@/components/share/useStoryPlayer": `
    export const useStoryPlayer = () => ({ content: globalThis.testStory, reload: () => {} });
  `,
  "@/components/share/useStoryVideo": `
    export const useStoryVideo = () => ({ cancel: () => {}, feedback: null, mimeType: null, state: { status: "idle" } });
  `,
  "next/dynamic": "export default () => ({ isCaptain }) => `[avatar${isCaptain ? ' with the armband' : ''}]`;",
  "next/image": "export default ({ alt, src }) => `[image ${alt}: ${src}]`;",
  "next/link": "export default ({ children, href }) => `${children} (${href})`;",
});
const { SharePage } = await import("./SharePage.tsx");

const CLAIM: ShareClaim = {
  createdAt: "2026-12-30T18:00:00.000Z",
  id: "claim-id",
  instagramHandle: "craque",
  rejectReason: null,
  reviewedAt: null,
  status: "pending",
};

function createStory(role: string | null): ServerData<StoryPlayer> {
  return {
    data: {
      avatar3dConfig: {} as StoryPlayer["avatar3dConfig"],
      inviteCode: "23456789ABCD",
      profile: { club: { logoUrl: null, name: "Palmeiras", role }, level: { id: 1, name: null }, name: "Craque", totalGoals: 1 },
    },
    status: "ready",
  };
}

beforeEach(() => {
  testGlobal.testClaim = { content: { data: null, status: "ready" } };
  testGlobal.testImage = { imageUrl: "blob:story" };
  testGlobal.testStory = createStory(null);
});

const renderPage = () => renderToStaticMarkup(createElement(SharePage));

test("shows the image, how to share it, whom to tag and the form", () => {
  const html = renderPage();

  assert.match(html, /1 VIP de 24 horas, que não expira/);
  assert.match(html, /\[image Imagem para o Story de Craque: blob:story\].*Compartilhar no Instagram.*Baixar imagem/);
  assert.match(html, /href="https:\/\/www\.instagram\.com\/brazucagol\/"[^>]*>@brazucagol</);
  assert.match(html, /role="tab"[^>]*>Imagem<.*role="tab"[^>]*>Vídeo</);
  assert.match(html, /perfil público/);
  assert.match(html, /O @ do seu Instagram.*>Já postei</);
  assert.doesNotMatch(html, /disabled=""|\[avatar/);
});

test("the buttons wait for the image, which waits for the avatar", () => {
  testGlobal.testImage = { imageUrl: null, isAvatarNeeded: true };
  const html = renderPage();

  assert.match(html, /\[avatar\].*Criando a sua imagem\.\.\./);
  assert.equal(html.match(/<button[^>]* disabled=""/g)?.length, 2);

  testGlobal.testStory = createStory("captain");
  assert.match(renderPage(), /\[avatar with the armband\]/);
});

test("without the image, the player can try again and can still send the @", () => {
  testGlobal.testImage = { hasFailed: true };
  assert.match(renderPage(), /Não foi possível criar a sua imagem\..*Tentar novamente.*O @ do seu Instagram/);

  testGlobal.testStory = { failure: { isSessionRefused: false, message: "Falhou." }, status: "failed" };
  assert.match(renderPage(), /Falhou\..*Tentar novamente.*O @ do seu Instagram/);

  testGlobal.testStory = { status: "loading" };
  assert.match(renderPage(), /Carregando\.\.\..*O @ do seu Instagram/);
});

test("shows the status of the claim, and the form again only after a rejection", () => {
  testGlobal.testClaim = { content: { data: CLAIM, status: "ready" } };
  assert.match(renderPage(), /Em conferência.*@craque/);
  assert.doesNotMatch(renderPage(), /<form/);

  testGlobal.testClaim = { content: { data: { ...CLAIM, status: "approved" }, status: "ready" } };
  assert.match(renderPage(), /Aprovado.*ganhou 1 VIP/);
  assert.doesNotMatch(renderPage(), /<form/);

  testGlobal.testClaim = {
    content: { data: { ...CLAIM, rejectReason: "Perfil <b>", status: "rejected" }, status: "ready" },
  };
  assert.match(renderPage(), /Recusado.*Motivo: Perfil &lt;b&gt;.*<form.*Enviar de novo/);
});

test("the form is locked while the claim is sent, and says what happened", () => {
  testGlobal.testClaim = {
    content: { data: null, status: "ready" },
    feedback: { text: "Este Instagram já foi enviado.", tone: "error" },
    isSending: true,
  };
  const html = renderPage();

  assert.match(html, /role="alert".*Este Instagram já foi enviado\..*Enviando\.\.\./);
  assert.equal(html.match(/<(button|input)[^>]* disabled=""/g)?.length, 2);
});

test("says that the claim is loading, or why it could not be loaded", () => {
  testGlobal.testClaim = { content: { status: "loading" } };
  assert.match(renderPage(), /3\. Já postei.*Carregando\.\.\./);

  testGlobal.testClaim = {
    content: { failure: { isSessionRefused: false, message: "Não carregou." }, status: "failed" },
  };
  assert.match(renderPage(), /3\. Já postei.*Não carregou\..*Tentar novamente/);
});
