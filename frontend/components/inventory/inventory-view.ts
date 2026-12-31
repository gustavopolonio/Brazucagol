import type { InventoryItem } from "@/components/inventory/inventory-data";
import type { ActiveVipState } from "@/components/layout/player-summary-view";
import type { PlayerItem } from "@/lib/inventory-api";

import { ApiError, NO_RESPONSE_STATUS } from "../../lib/api-client.ts";
import type { Unverified } from "../../lib/game-data-api.ts";
import { formatVipTime, MAX_ACTIVE_VIP_SECONDS } from "./vip-time.ts";

/**
 * - `sessionExpired`: the API does not accept the session anymore.
 * - `withoutPlayer`: the user has no player.
 */
export type InventoryLoadFailure = {
  message: string;
  reason: "failed" | "sessionExpired" | "withoutPlayer";
};

export type InventoryFeedback = {
  text: string;
  tone: "error" | "success";
};

const SESSION_EXPIRED_TEXT = "Sua sessão terminou. Entre novamente.";
const WITHOUT_PLAYER_TEXT = "Não encontramos o seu jogador. Você precisa de um jogador para ter um inventário.";
const UNUSABLE_ITEM_TEXT = "Este item não pode ser usado como VIP.";

/** The errors of `POST /players/items/vip/consume` that the player can understand. */
const VIP_USE_ERROR_TEXTS = new Map([
  ["Player does not have enough VIP item quantity.", "Você não tem mais essa quantidade de VIPs guardados, ou uma parte deles venceu."],
  ["Player not found.", WITHOUT_PLAYER_TEXT],
  ["Provided item is not a VIP item.", UNUSABLE_ITEM_TEXT],
  ["Store item not found.", UNUSABLE_ITEM_TEXT],
  ["VIP item has invalid durationSeconds.", UNUSABLE_ITEM_TEXT],
]);

export function toInventoryItems(playerItems: PlayerItem[]): InventoryItem[] {
  return playerItems.map(({ durationSeconds, ...playerItem }) => ({
    ...playerItem,
    durationSeconds: durationSeconds ?? undefined,
  }));
}

export function getInventoryLoadFailure(error: unknown): InventoryLoadFailure {
  if (error instanceof ApiError) {
    if (error.status === 401) {
      return { message: SESSION_EXPIRED_TEXT, reason: "sessionExpired" };
    }

    if (error.status === 404 && error.serverMessage === "Player not found.") {
      return { message: WITHOUT_PLAYER_TEXT, reason: "withoutPlayer" };
    }

    if (error.status === NO_RESPONSE_STATUS) {
      return { message: "Não foi possível falar com o servidor.", reason: "failed" };
    }
  }

  return { message: "Não foi possível carregar o seu inventário.", reason: "failed" };
}

/**
 * What to tell when the items changed while the player confirmed the use of a VIP. `currentVip` is `null` when there is
 * none left, and then the confirmation closes.
 */
export function getChosenVipNotice(
  chosenVip: Pick<InventoryItem, "name" | "quantity">,
  currentVip: Pick<InventoryItem, "quantity"> | null,
): string | null {
  if (!currentVip) {
    return `${chosenVip.name}: o que você ia usar venceu ou já foi usado.`;
  }

  return currentVip.quantity < chosenVip.quantity
    ? "Uma parte destes VIPs venceu ou já foi usada. Confira a quantidade."
    : null;
}

export function getVipUsedFeedback(vipExpiresAt: Date | null): InventoryFeedback {
  if (!vipExpiresAt) {
    return { text: "VIP ativado!", tone: "success" };
  }

  const expirationText = vipExpiresAt.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
  return { text: `VIP ativado! Válido até ${expirationText}.`, tone: "success" };
}

/** With the time of the profile, which the server sends. The clock of this device only tells how much of it is left. */
export function getActiveVipLimitText(profile: ActiveVipState["profile"], currentDate: Date): string {
  const maxTimeText = formatVipTime(MAX_ACTIVE_VIP_SECONDS);

  if (!profile) {
    return `Você pode ter até ${maxTimeText} de VIP ativo.`;
  }

  const secondsLeft =
    profile.isVipActive && profile.vipExpiresAt
      ? Math.ceil((profile.vipExpiresAt.getTime() - currentDate.getTime()) / 1000)
      : 0;

  if (secondsLeft <= 0) {
    return `Você pode ativar até ${maxTimeText} de VIP.`;
  }

  const availableSeconds = MAX_ACTIVE_VIP_SECONDS - secondsLeft;

  return `Tempo ativo: ${formatVipTime(secondsLeft)}. ${
    availableSeconds < 60
      ? `Você já está no limite de ${maxTimeText}.`
      : `Ainda dá para ativar ${formatVipTime(availableSeconds)}, até o limite de ${maxTimeText}.`
  }`;
}

type ActiveVipLimitResponse = { availableSeconds: number; error: string; maxActiveVipSeconds: number };

/** `null` when the VIP was not refused because of the limit. The server refuses the whole quantity, and uses nothing. */
function getActiveVipLimitErrorText(error: unknown): string | null {
  const response = error instanceof ApiError ? (error.responseBody as Unverified<ActiveVipLimitResponse>) : null;

  if (response?.error !== "active_vip_limit_exceeded") {
    return null;
  }

  const { availableSeconds, maxActiveVipSeconds } = response;
  const maxSeconds = typeof maxActiveVipSeconds === "number" ? maxActiveVipSeconds : MAX_ACTIVE_VIP_SECONDS;
  const limitText = `limite de ${formatVipTime(maxSeconds)} de VIP ativo`;
  const tryAnotherText = "Nenhum VIP foi usado: escolha uma quantidade menor ou outro VIP.";

  // Without a readable time, or without any active VIP, only the limit is known to be the problem.
  if (typeof availableSeconds !== "number" || availableSeconds >= maxSeconds) {
    return `Isso passa do ${limitText}. ${tryAnotherText}`;
  }

  return availableSeconds < 60
    ? `Você já está no ${limitText}. Nenhum VIP foi usado: espere uma parte do tempo passar para usar mais.`
    : `Você já tem VIP ativo demais: só dá para ativar mais ${formatVipTime(availableSeconds)}, até o ${limitText}. ${tryAnotherText}`;
}

export function getVipUseErrorFeedback(error: unknown): InventoryFeedback {
  if (error instanceof ApiError && error.status === 401) {
    return { text: SESSION_EXPIRED_TEXT, tone: "error" };
  }

  const knownErrorText =
    getActiveVipLimitErrorText(error) ??
    (error instanceof ApiError ? VIP_USE_ERROR_TEXTS.get(error.serverMessage ?? "") : undefined);

  return {
    // Without a clear answer the VIP may have been used, so the player must not just try again.
    text: knownErrorText ?? "Não foi possível confirmar o uso do VIP. Confira seus itens antes de tentar de novo.",
    tone: "error",
  };
}
