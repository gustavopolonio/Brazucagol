import { ApiError } from "./api-client.ts";
import { isSessionRefusal } from "./session-refusal.ts";
import type { ActionFeedback } from "./transfer-messages.ts";

const NOT_SOLD_FOR_COINS_TEXT = "Este item não é vendido por moedas.";
const TRY_AGAIN_TEXT = "Não foi possível fazer a compra agora. Tente novamente.";

/** The errors of `POST /store/purchases` that the player can understand. The keys are the messages of the server. */
const PURCHASE_ERROR_TEXTS = new Map([
  ["Player does not have enough coins.", "Moedas insuficientes para esta compra."],
  ["Player not found.", "Não encontramos o seu jogador."],
  ["Store item cannot be purchased with player coins.", NOT_SOLD_FOR_COINS_TEXT],
  ["Store item does not have a coin price.", NOT_SOLD_FOR_COINS_TEXT],
  ["Store item is not available in store.", "Este item não está mais à venda."],
  ["Store item not found.", "Este item não existe mais."],
  ["Unable to complete player item purchase.", TRY_AGAIN_TEXT],
  ["totalPrice must be a positive integer.", TRY_AGAIN_TEXT],
]);

export function getPurchasedFeedback(itemName: string, quantity: number): ActionFeedback {
  return {
    text: `Compra feita! ${itemName} x${quantity.toLocaleString("pt-BR")} já está no seu inventário.`,
    tone: "success",
  };
}

export function getPurchaseErrorFeedback(error: unknown): ActionFeedback {
  if (isSessionRefusal(error)) {
    return { text: "Sua sessão terminou. Entre novamente.", tone: "error" };
  }

  const knownErrorText = PURCHASE_ERROR_TEXTS.get((error instanceof ApiError && error.serverMessage) || "");

  return {
    // Without a clear answer the item may have been bought, so the player must not just try again.
    text: knownErrorText ?? "Não foi possível confirmar a compra. Confira as suas moedas antes de tentar de novo.",
    tone: "error",
  };
}
