import assert from "node:assert/strict";
import { test } from "node:test";

import type { PlayerNotification } from "../../lib/notifications-api.ts";
import { getNotificationLink, getNotificationText, toNotificationItems } from "./notifications-view.ts";

function createNotification(type: string, payload: PlayerNotification["payload"] = {}): PlayerNotification {
  return { createdAt: new Date(2026, 4, 1, 9, 5).toISOString(), id: "notification-1", payload, readAt: null, type };
}

test("writes each notification of the server in Portuguese", () => {
  const cases: [string, PlayerNotification["payload"], string, string][] = [
    ["vip_received", { quantity: 2, reason: "store_purchase_real_money" }, "Loja", "Compra registrada: VIP (2 unidades). Já está no seu inventário."],
    ["vip_received", { quantity: 1, reason: "hour_leaderboard_reward" }, "Sistema", "Você recebeu: VIP. Já está no seu inventário."],
    [
      "vip_received",
      { lots: [{ expiresAt: null, expiryType: "never", quantity: 1 }], quantity: 1, reason: "invite_reward", vipDurationSeconds: 86_400 },
      "Sistema",
      "Um amigo criou um jogador pelo seu convite. Prêmio: VIP de 1 dia. Vencimento do VIP: não expira. Já está no seu inventário.",
    ],
    [
      "vip_received",
      { lots: [{ expiresAt: null, expiryType: "never", quantity: 1 }], quantity: 1, reason: "share_reward", vipDurationSeconds: 86_400 },
      "Sistema",
      "O seu Story no Instagram foi aprovado. Prêmio: VIP de 1 dia. Vencimento do VIP: não expira. Já está no seu inventário.",
    ],
    ["transfer_pass_received", { quantity: 1, reason: "store_purchase_player_coins" }, "Loja", "Compra registrada: passe de transferência. Já está no seu inventário."],
    ["transfer_pass_received", { reason: "transfer_proposal_expired" }, "Sistema", "O passe de transferência de uma proposta encerrada voltou para o inventário do clube."],
    ["transfer_proposal_received", { expiresAt: new Date(2026, 4, 3, 14, 30).toISOString() }, "Sistema", "Um clube quer contratar você. A proposta vale até 03/05/2026 às 14:30."],
    ["transfer_proposal_accepted", { takesEffectNextRound: true }, "Sistema", "Um jogador aceitou a proposta de transferência do seu clube. Ele chega no fim da rodada."],
    ["transfer_proposal_denied", { reason: "denied" }, "Sistema", "O jogador recusou a proposta de transferência do seu clube."],
    ["transfer_proposal_denied", { reason: "constructor" }, "Sistema", "Uma proposta de transferência do seu clube foi encerrada."],
    ["achievement_unlocked", { description: "Marque 100 gols.", name: "Artilheiro" }, "Sistema", "Conquista desbloqueada: Artilheiro. Marque 100 gols."],
    [
      "system",
      { coinReward: 1500, goals: 12, message: "Hourly", placement: 1, reason: "hour_leaderboard_reward", vipDurationSeconds: 86_400 },
      "Sistema",
      "Você ficou em 1º lugar na artilharia da hora, com 12 gols. Prêmio: 1.500 moedas e VIP de 1 dia.",
    ],
    [
      "system",
      { coinReward: 100, recordType: "round_goals", recordValue: 40, vipDurationSeconds: 604_800, vipQuantity: 2 },
      "Sistema",
      "Você tem o recorde de gols em uma rodada da temporada: 40. Prêmio: 100 moedas e 2 × VIP de 7 dias.",
    ],
    ["system", { coinReward: 300, reason: "cup_prize" }, "Sistema", "Seu clube recebeu o prêmio da copa. Prêmio: 300 moedas."],
    ["system", { newClubId: "club", newClubName: "Aurora" }, "Sistema", "Agora você joga no Aurora."],
    ["system", { newClubId: "club", takesEffectNextRound: true }, "Sistema", "Você aceitou a proposta de transferência. A troca de clube acontece no fim da rodada."],
    ["system", { itemId: "item", quantity: 1 }, "Sistema", "Você recebeu: item. Já está no seu inventário."],
  ];

  for (const [type, payload, authorName, body] of cases) {
    assert.deepEqual(getNotificationText(createNotification(type, payload)), { authorName, body });
  }
});

test("tells when the VIPs of a prize or of a gift expire", () => {
  // Already June 4 in UTC.
  const expiresAt = "2026-06-04T01:30:00.000Z";
  const fixedLot = { expiresAt, expiryType: "fixed_date", quantity: 1 };
  const nextSeasonLot = { expiresAt: null, expiryType: "end_of_next_season", quantity: 2 };
  const cases: [unknown, string][] = [
    [[fixedLot], " Vencimento do VIP: 03/06/2026 às 22:30 (Brasília)."],
    [[nextSeasonLot], " Vencimento do VIP: fim da próxima temporada."],
    [[{ ...nextSeasonLot, expiresAt }], " Vencimento do VIP: fim da temporada, previsto para 03/06/2026 às 22:30 (Brasília)."],
    [[{ expiresAt: null, expiryType: "never", quantity: 1 }], " Vencimento do VIP: não expira."],
    [[fixedLot, nextSeasonLot], " Vencimento do VIP: 1 × 03/06/2026 às 22:30 (Brasília); 2 × fim da próxima temporada."],
    [[], ""],
    [[null, { ...fixedLot, expiryType: "unknown" }], ""],
    ["lots", ""],
  ];

  for (const [lots, expiryText] of cases) {
    assert.equal(
      getNotificationText(createNotification("vip_received", { lots, quantity: 1, reason: "Artilheiro" })).body,
      `Você recebeu: VIP. Já está no seu inventário.${expiryText}`,
    );
    assert.equal(
      getNotificationText(createNotification("system", { coinReward: 300, lots, reason: "cup_prize", vipDurationSeconds: 86_400, vipQuantity: 2 })).body,
      `Seu clube recebeu o prêmio da copa. Prêmio: 300 moedas e 2 × VIP de 1 dia.${expiryText}`,
    );
  }
});

test("an unknown type or payload has a generic text, never the one of the server", () => {
  for (const [type, payload] of [
    ["new_type", { message: "Something new" }],
    ["system", { message: "Something new" }],
    ["system", { newClubName: { name: "Aurora" }, reason: 5 }],
  ] as const) {
    assert.deepEqual(getNotificationText(createNotification(type, payload)), {
      authorName: "Sistema",
      body: "Você recebeu um novo aviso.",
    });
  }

  assert.equal(getNotificationText(createNotification("transfer_proposal_received")).body, "Um clube quer contratar você.");
  assert.equal(getNotificationText(createNotification("achievement_unlocked")).body, "Você desbloqueou uma conquista.");
});

test("only an unlocked achievement has a link, to the achievements screen", () => {
  const link = { href: "/conquistas", label: "Ver conquistas" };

  // The payload does not matter: the server may send one without the name.
  assert.deepEqual(getNotificationLink(createNotification("achievement_unlocked")), link);

  for (const type of ["new_type", "system", "vip_received", "transfer_proposal_received", ""]) {
    assert.equal(getNotificationLink(createNotification(type, { code: "first_goal", name: "Artilheiro" })), null);
  }

  assert.deepEqual(
    toNotificationItems([createNotification("achievement_unlocked"), createNotification("new_type")]).map((item) => item.link),
    [null, link],
  );
});

test("shows the newest notification at the end", () => {
  const newestNotification = createNotification("vip_received");
  const readNotification = { ...createNotification("new_type"), id: "notification-0", readAt: "2026-05-02T00:00:00.000Z" };

  assert.deepEqual(
    toNotificationItems([newestNotification, readNotification]).map(({ id, isUnread, sentAt, sentAtDate }) => [
      id,
      isUnread,
      sentAt,
      sentAtDate,
    ]),
    [
      ["notification-0", false, "09:05", "2026-05-01"],
      ["notification-1", true, "09:05", "2026-05-01"],
    ],
  );
});
