import { ApiError } from "./api-client.ts";
import type { Unverified } from "./game-data-api.ts";
import type { ActionFeedback } from "./transfer-messages.ts";

/** The refusals of `backend/src/services/shareClaimError.ts` to a player, by code. */
export const SHARE_CLAIM_REFUSAL_TEXTS: Record<string, string> = {
  instagram_handle_in_use: "Este Instagram já foi enviado por outro jogador. Confira se você escreveu o seu @.",
  player_not_found: "O seu jogador não existe mais.",
  share_claim_already_approved: "Você já ganhou o VIP deste compartilhamento.",
  share_claim_already_pending: "Você já enviou o seu @. Espere a conferência.",
};

function getShareClaimErrorText(error: unknown): string {
  if (!(error instanceof ApiError)) {
    return "Não foi possível enviar. Tente novamente.";
  }

  const code = (error.responseBody as Unverified<{ error: string }>)?.error;

  if (typeof code === "string" && Object.hasOwn(SHARE_CLAIM_REFUSAL_TEXTS, code)) {
    return SHARE_CLAIM_REFUSAL_TEXTS[code];
  }

  switch (error.status) {
  case 400:
    return "O servidor não aceitou este @. Confira o que você escreveu.";

  case 401:
    return "Sua sessão terminou. Entre novamente.";

  case 403:
    return "Esta conta não pode enviar um compartilhamento.";

  default:
    // The claim may have been saved, but to repeat it is safe: a player has only one pending claim.
    return "Não foi possível confirmar o envio. Tente novamente.";
  }
}

export function getShareClaimErrorFeedback(error: unknown): ActionFeedback {
  return { text: getShareClaimErrorText(error), tone: "error" };
}
