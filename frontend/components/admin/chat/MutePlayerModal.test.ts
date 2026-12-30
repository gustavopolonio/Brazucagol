import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import type { NewChatMute } from "../../../lib/admin-chat-api.ts";
import { registerComponentLoader } from "../../../lib/component-test-loader.ts";

const testGlobal = globalThis as unknown as { confirmModal: () => void };

// The real one is not rendered without a browser. This one keeps what its button does.
registerComponentLoader({
  "@/components/ui/ConfirmationModal": `
    export const ConfirmationModal = ({ children, onConfirm }) => {
      globalThis.confirmModal = onConfirm;
      return children;
    };
  `,
});
const { MutePlayerModal } = await import("./MutePlayerModal.tsx");

let confirmedMutes: NewChatMute[];

beforeEach(() => {
  confirmedMutes = [];
});

function renderModal(): string {
  return renderToStaticMarkup(
    createElement(MutePlayerModal, {
      onCancel: () => {},
      onConfirm: (chatMute) => confirmedMutes.push(chatMute),
      player: { id: "player-id", name: "Canhotinha10" },
    }),
  );
}

test("the reason is a required field of up to 300 characters", () => {
  const html = renderModal();

  assert.match(html, /<input(?=[^>]* required="")(?=[^>]* maxLength="300")/);
  assert.match(html, /Obrigatório\. Só os administradores veem o motivo\./);
});

test("does not mute without a reason", () => {
  renderModal();
  testGlobal.confirmModal();

  assert.deepEqual(confirmedMutes, []);
});
