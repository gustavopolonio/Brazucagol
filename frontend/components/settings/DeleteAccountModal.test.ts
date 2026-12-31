import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { registerComponentLoader } from "../../lib/component-test-loader.ts";
import type { ServerList } from "../../lib/server-list.ts";

type TestGlobal = {
  testDeletion?: { failureMessage: string | null; isDeleting: boolean; nicknameList: ServerList<string> };
  testTypedNickname?: string;
};

const testGlobal = globalThis as unknown as TestGlobal;
const NICKNAME_LIST: ServerList<string> = { items: ["Canhotinha10"], status: "ready" };

// The window is the real one, without the portal and the requests. The nickname is typed by the test, because the
// state does not change in a static render.
registerComponentLoader({
  "@/components/settings/useDeleteAccount": `
    export const useDeleteAccount = () => ({
      ...globalThis.testDeletion,
      deleteAccount: () => {},
      reloadNickname: () => {},
    });
  `,
  "@/components/ui/Modal": `export const Modal = ({ children }) => children;`,
  react: `
    export const useId = () => "input-id";
    export const useState = () => [globalThis.testTypedNickname, () => {}];
  `,
});
const { DeleteAccountModal } = await import("./DeleteAccountModal.tsx");

function renderModal(
  typedNickname: string,
  deletion: Partial<NonNullable<TestGlobal["testDeletion"]>> = {},
) {
  testGlobal.testDeletion = { failureMessage: null, isDeleting: false, nicknameList: NICKNAME_LIST, ...deletion };
  testGlobal.testTypedNickname = typedNickname;
  const html = renderToStaticMarkup(createElement(DeleteAccountModal, { onClose: () => {} }));
  const [, submitAttributes, submitLabel] = /<button([^>]*type="submit"[^>]*)>([^<]*)</.exec(html) ?? [];

  return { html, isSubmitDisabled: submitAttributes?.includes("disabled=\"\""), submitLabel };
}

test("only the nickname of the player lets the account be deleted", () => {
  const cases: [string, boolean][] = [
    ["", true],
    ["Canhotinha", true],
    ["canhotinha10", true],
    ["Canhotinha10", false],
    [" Canhotinha10 ", false],
  ];

  for (const [typedNickname, isDisabled] of cases) {
    const { html, isSubmitDisabled, submitLabel } = renderModal(typedNickname);

    assert.deepEqual([isSubmitDisabled, submitLabel], [isDisabled, "Excluir conta"], typedNickname);
    assert.match(html, /digite o seu apelido:.*Canhotinha10/);
  }
});

test("while it is deleting nothing can be sent again", () => {
  const { html, isSubmitDisabled, submitLabel } = renderModal("Canhotinha10", { isDeleting: true });

  assert.deepEqual([isSubmitDisabled, submitLabel], [true, "Excluindo..."]);
  assert.equal(html.match(/disabled=""/g)?.length, 3);
});

test("a failure can be tried again, with the same nickname", () => {
  const { html, isSubmitDisabled, submitLabel } = renderModal("Canhotinha10", {
    failureMessage: "Não foi possível excluir a conta.",
  });

  assert.deepEqual([isSubmitDisabled, submitLabel], [false, "Tentar novamente"]);
  assert.match(html, /role="alert"[^>]*>Não foi possível excluir a conta\./);
});

test("without the nickname there is nothing to confirm", () => {
  const { html, submitLabel } = renderModal("", {
    nicknameList: { failure: { isSessionRefused: false, message: "Não foi possível carregar." }, status: "failed" },
  });

  assert.equal(submitLabel, undefined);
  assert.match(html, /Não foi possível carregar\..*Tentar novamente/);
  assert.match(renderModal("", { nicknameList: { status: "loading" } }).html, /Carregando/);
});
