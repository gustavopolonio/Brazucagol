import type { PlayerNotification } from "@/lib/notifications-api";

import { brasiliaTimeLabel, formatBrasiliaDate, formatBrasiliaTime } from "../../lib/brasiliaTime.ts";
import { isItemLot, type ItemLot } from "../../lib/item-lots.ts";
import { formatLocalDateTime, formatLocalTime, getLocalDateValue } from "./message-dates.ts";
import type { MessageItemView, MessageLink, MessageThreadView } from "./messages-view.ts";

type Payload = PlayerNotification["payload"];

type NotificationText = {
  authorName: "Loja" | "Sistema";
  body: string;
};

const SECONDS_PER_HOUR = 60 * 60;
const SECONDS_PER_DAY = 24 * SECONDS_PER_HOUR;

export const NOTIFICATIONS_THREAD: MessageThreadView = {
  accentColor: "#2563eb",
  avatarLabel: "BG",
  category: "system",
  id: "system",
  lastMessageAt: "",
  messages: [],
  subtitle: "Informações sobre compras, conquistas e progresso",
  title: "Sistema Brazucagol",
};

const numberFormatter = new Intl.NumberFormat("pt-BR");

const LEADERBOARD_NAME_BY_REASON: Record<string, string> = {
  hour_leaderboard_reward: "da hora",
  round_leaderboard_reward: "da rodada",
  season_leaderboard_reward: "da temporada",
};

const RECORD_NAME_BY_TYPE: Record<string, string> = {
  hour_goals: "gols em uma hora",
  round_goals: "gols em uma rodada",
};

const CLUB_PRIZE_BY_REASON: Record<string, string> = {
  cup_prize: "o prêmio da copa",
  league_match_bonus: "o bônus da partida da liga",
  league_prize: "o prêmio da liga",
};

const DENIED_PROPOSAL_BY_REASON: Record<string, string> = {
  another_proposal_accepted: "O jogador aceitou a proposta de outro clube.",
  denied: "O jogador recusou a proposta de transferência do seu clube.",
  expired: "A proposta de transferência do seu clube expirou sem resposta.",
  target_player_self_transferred: "O jogador trocou de clube, e a proposta do seu clube foi encerrada.",
};

const VIP_ORIGIN_BY_REASON: Record<string, string> = {
  invite_reward: "Um amigo criou um jogador pelo seu convite.",
  share_reward: "O seu Story no Instagram foi aprovado.",
};

/** The payload is not checked by the API client: anything that is not the expected type counts as missing. */
function getText(payload: Payload, field: string): string | null {
  const value = payload[field];

  return typeof value === "string" && value ? value : null;
}

function getNumber(payload: Payload, field: string): number | null {
  const value = payload[field];

  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function getByReason(texts: Record<string, string>, key: string | null): string | null {
  return key !== null && Object.hasOwn(texts, key) ? texts[key] : null;
}

function formatVipDuration(durationSeconds: number): string {
  const isInDays = durationSeconds >= SECONDS_PER_DAY;
  const amount = Math.round(durationSeconds / (isInDays ? SECONDS_PER_DAY : SECONDS_PER_HOUR));
  const unit = isInDays ? "dia" : "hora";

  return `VIP de ${amount} ${unit}${amount === 1 ? "" : "s"}`;
}

function getPrizeText(payload: Payload): string {
  const coinReward = getNumber(payload, "coinReward");
  const vipDurationSeconds = getNumber(payload, "vipDurationSeconds");
  const vipQuantity = getNumber(payload, "vipQuantity") ?? 1;
  const prizes = [
    coinReward ? `${numberFormatter.format(coinReward)} moedas` : null,
    vipDurationSeconds && vipQuantity
      ? `${vipQuantity > 1 ? `${vipQuantity} × ` : ""}${formatVipDuration(vipDurationSeconds)}`
      : null,
  ].filter((prize) => prize !== null);

  return `${prizes.length > 0 ? ` Prêmio: ${prizes.join(" e ")}.` : ""}${getExpiryText(payload)}`;
}

/** In Brasília time, like in the inventory. The other dates of the notifications are in the one of the device. */
function formatExpirationDate(expiresAt: string): string {
  const expirationDate = new Date(expiresAt);

  return `${formatBrasiliaDate(expirationDate)} às ${formatBrasiliaTime(expirationDate)} ${brasiliaTimeLabel}`;
}

/** The date of the season is the one that was known when the notification was sent: a pause can still change it. */
function getLotExpiryText({ expiresAt, expiryType }: ItemLot): string {
  if (expiryType === "end_of_next_season") {
    return expiresAt === null
      ? "fim da próxima temporada"
      : `fim da temporada, previsto para ${formatExpirationDate(expiresAt)}`;
  }

  return expiresAt === null ? "não expira" : formatExpirationDate(expiresAt);
}

/** Only the VIPs have `lots`, and the notifications from before the expiry have none. */
function getExpiryText({ lots }: Payload): string {
  const itemLots = Array.isArray(lots) ? lots.filter(isItemLot) : [];
  const expiryTexts = itemLots.map(
    (lot) => `${itemLots.length > 1 ? `${numberFormatter.format(lot.quantity)} × ` : ""}${getLotExpiryText(lot)}`,
  );

  return expiryTexts.length > 0 ? ` Vencimento do VIP: ${expiryTexts.join("; ")}.` : "";
}

function getQuantityText(payload: Payload): string {
  const quantity = getNumber(payload, "quantity");

  return quantity !== null && quantity > 1 ? ` (${numberFormatter.format(quantity)} unidades)` : "";
}

function isStorePurchase(payload: Payload): boolean {
  return getText(payload, "reason")?.startsWith("store_purchase_") ?? false;
}

function getItemText(payload: Payload, itemName: string): NotificationText {
  const item = `${itemName}${getQuantityText(payload)}`;
  const expiryText = getExpiryText(payload);

  return isStorePurchase(payload)
    ? { authorName: "Loja", body: `Compra registrada: ${item}. Já está no seu inventário.${expiryText}` }
    : { authorName: "Sistema", body: `Você recebeu: ${item}. Já está no seu inventário.${expiryText}` };
}

function getSystemText(payload: Payload): NotificationText {
  const reason = getText(payload, "reason");
  const leaderboardName = getByReason(LEADERBOARD_NAME_BY_REASON, reason);
  const recordName = getByReason(RECORD_NAME_BY_TYPE, getText(payload, "recordType"));
  const clubPrize = getByReason(CLUB_PRIZE_BY_REASON, reason);
  const newClubName = getText(payload, "newClubName");
  const goals = getNumber(payload, "goals");
  const placement = getNumber(payload, "placement");

  if (leaderboardName) {
    const placementText = placement === null ? "Você foi premiado" : `Você ficou em ${placement}º lugar`;
    const goalsText = goals === null ? "" : `, com ${numberFormatter.format(goals)} ${goals === 1 ? "gol" : "gols"}`;

    return {
      authorName: "Sistema",
      body: `${placementText} na artilharia ${leaderboardName}${goalsText}.${getPrizeText(payload)}`,
    };
  }

  if (recordName) {
    const recordValue = getNumber(payload, "recordValue");
    const recordText = recordValue === null ? "" : `: ${numberFormatter.format(recordValue)}`;

    return {
      authorName: "Sistema",
      body: `Você tem o recorde de ${recordName} da temporada${recordText}.${getPrizeText(payload)}`,
    };
  }

  if (clubPrize) {
    return { authorName: "Sistema", body: `Seu clube recebeu ${clubPrize}.${getPrizeText(payload)}` };
  }

  if (newClubName) {
    return { authorName: "Sistema", body: `Agora você joga no ${newClubName}.` };
  }

  if (getText(payload, "newClubId")) {
    return {
      authorName: "Sistema",
      body: payload.takesEffectNextRound === true
        ? "Você aceitou a proposta de transferência. A troca de clube acontece no fim da rodada."
        : "Você aceitou a proposta de transferência e já está no novo clube.",
    };
  }

  if (getText(payload, "itemId")) {
    return getItemText(payload, "item");
  }

  return { authorName: "Sistema", body: "Você recebeu um novo aviso." };
}

function getVipText(payload: Payload): NotificationText {
  const originText = getByReason(VIP_ORIGIN_BY_REASON, getText(payload, "reason"));

  return originText
    ? { authorName: "Sistema", body: `${originText}${getPrizeText(payload)} Já está no seu inventário.` }
    : getItemText(payload, "VIP");
}

/** Never shows the text of the server, which is in English. */
export function getNotificationText({ payload, type }: PlayerNotification): NotificationText {
  switch (type) {
  case "achievement_unlocked": {
    const name = getText(payload, "name");
    const description = getText(payload, "description");

    return {
      authorName: "Sistema",
      body: name
        ? `Conquista desbloqueada: ${name}.${description ? ` ${description}` : ""}`
        : "Você desbloqueou uma conquista.",
    };
  }

  case "system":
    return getSystemText(payload);

  case "transfer_pass_received":
    return getText(payload, "reason")?.startsWith("transfer_proposal_")
      ? {
        authorName: "Sistema",
        body: "O passe de transferência de uma proposta encerrada voltou para o inventário do clube.",
      }
      : getItemText(payload, "passe de transferência");

  case "transfer_proposal_accepted":
    return {
      authorName: "Sistema",
      body: `Um jogador aceitou a proposta de transferência do seu clube.${
        payload.takesEffectNextRound === true ? " Ele chega no fim da rodada." : ""
      }`,
    };

  case "transfer_proposal_denied":
    return {
      authorName: "Sistema",
      body: getByReason(DENIED_PROPOSAL_BY_REASON, getText(payload, "reason")) ??
        "Uma proposta de transferência do seu clube foi encerrada.",
    };

  case "transfer_proposal_received": {
    const expiresAt = new Date(getText(payload, "expiresAt") ?? NaN);

    return {
      authorName: "Sistema",
      body: `Um clube quer contratar você.${
        Number.isNaN(expiresAt.getTime()) ? "" : ` A proposta vale até ${formatLocalDateTime(expiresAt)}.`
      }`,
    };
  }

  case "vip_received":
    return getVipText(payload);

  default:
    return { authorName: "Sistema", body: "Você recebeu um novo aviso." };
  }
}

/** `null` when no screen shows more about the notification. */
export function getNotificationLink({ type }: PlayerNotification): MessageLink | null {
  return type === "achievement_unlocked" ? { href: "/conquistas", label: "Ver conquistas" } : null;
}

/** The list comes from the newest one to the oldest one, and the screen shows the newest one at the end. */
export function toNotificationItems(notifications: PlayerNotification[]): MessageItemView[] {
  return notifications
    .map((notification) => {
      const createdAt = new Date(notification.createdAt);

      return {
        ...getNotificationText(notification),
        id: notification.id,
        isUnread: notification.readAt === null,
        link: getNotificationLink(notification),
        sentAt: formatLocalTime(createdAt),
        sentAtDate: getLocalDateValue(createdAt),
      };
    })
    .reverse();
}
