import assert from "node:assert/strict";
import { test } from "node:test";

import { copyInviteLink, getInvitedText, shareInviteLink } from "./invite-view.ts";

const LINK = "https://app.test/?ref=23456789ABCD";

test("says how many friends used the link, and when the rewards are over", () => {
  const getText = (invitedCount: number, rewardedCount: number) =>
    getInvitedText({ code: "23456789ABCD", invitedCount, maxRewards: 10, rewardedCount });

  assert.equal(getText(0, 0), "Nenhum amigo entrou pelo seu link ainda.");
  assert.equal(getText(1, 1), "1 amigo entrou pelo seu link.");
  assert.equal(getText(9, 9), "9 amigos entraram pelo seu link.");
  assert.match(getText(10, 10), /^10 amigos entraram pelo seu link\. Você já ganhou todas as recompensas/);
  assert.match(getText(25, 10), /^25 amigos .* os próximos convites não dão VIP\.$/);
});

test("copies the link, and says so when the browser does not let it", async () => {
  const copiedTexts: string[] = [];
  const clipboard = { writeText: async (text: string) => void copiedTexts.push(text) };
  const refused = { text: "Não foi possível copiar. Selecione o link e copie.", tone: "error" };

  assert.deepEqual(await copyInviteLink(LINK, clipboard), { text: "Link copiado!", tone: "success" });
  assert.deepEqual(copiedTexts, [LINK]);
  assert.deepEqual(await copyInviteLink(LINK, { writeText: () => Promise.reject(new Error("Denied")) }), refused);
  assert.deepEqual(await copyInviteLink(LINK, undefined), refused);
});

test("shares the link, and giving up is not a failure", async () => {
  const sharedLinks: (string | undefined)[] = [];
  const giveUp = Object.assign(new Error("Canceled"), { name: "AbortError" });

  assert.equal(await shareInviteLink(LINK, async ({ url }) => void sharedLinks.push(url)), null);
  assert.deepEqual(sharedLinks, [LINK]);
  assert.equal(await shareInviteLink(LINK, () => Promise.reject(giveUp)), null);
  assert.deepEqual(await shareInviteLink(LINK, () => Promise.reject(new Error("Denied"))), {
    text: "Não foi possível compartilhar. Copie o link.",
    tone: "error",
  });
});
