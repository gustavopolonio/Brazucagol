import type { InventoryItem } from "@/components/inventory/inventory-data";
import type { PlayerItem } from "@/lib/inventory-api";

import { ApiError, NO_RESPONSE_STATUS } from "../../lib/api-client.ts";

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
  ["Player does not have enough VIP item quantity.", "Você não tem mais essa quantidade de VIPs guardados."],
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

export function getVipUsedFeedback(vipExpiresAt: Date | null): InventoryFeedback {
  if (!vipExpiresAt) {
    return { text: "VIP ativado!", tone: "success" };
  }

  const expirationText = vipExpiresAt.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
  return { text: `VIP ativado! Válido até ${expirationText}.`, tone: "success" };
}

export function getVipUseErrorFeedback(error: unknown): InventoryFeedback {
  if (error instanceof ApiError && error.status === 401) {
    return { text: SESSION_EXPIRED_TEXT, tone: "error" };
  }

  const knownErrorText = error instanceof ApiError ? VIP_USE_ERROR_TEXTS.get(error.serverMessage ?? "") : undefined;

  return {
    // Without a clear answer the VIP may have been used, so the player must not just try again.
    text: knownErrorText ?? "Não foi possível confirmar o uso do VIP. Confira seus itens antes de tentar de novo.",
    tone: "error",
  };
}
