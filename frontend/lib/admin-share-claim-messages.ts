import { getAdminErrorFeedback, type ShareClaimAction } from "./admin-messages.ts";
import { ApiError } from "./api-client.ts";
import type { Unverified } from "./game-data-api.ts";
import type { ActionFeedback } from "./transfer-messages.ts";

/** The refusals of `backend/src/services/shareClaimError.ts` to an admin that need more than the text of their status. */
export const ADMIN_SHARE_CLAIM_REFUSAL_TEXTS: Record<string, string> = {
  share_claim_not_pending: "Este compartilhamento já foi conferido, então nada mudou.",
  share_claim_player_deleted: "O jogador foi apagado, então nada foi entregue. Este compartilhamento só pode ser recusado.",
  share_reward_item_missing:
    "A loja não tem o VIP de 24 horas, então nada foi entregue e o compartilhamento continua na lista. Cadastre os itens da loja e tente de novo.",
};

export function getAdminShareClaimErrorFeedback(action: ShareClaimAction, error: unknown): ActionFeedback {
  const code = error instanceof ApiError ? (error.responseBody as Unverified<{ error: string }>)?.error : null;

  return typeof code === "string" && Object.hasOwn(ADMIN_SHARE_CLAIM_REFUSAL_TEXTS, code)
    ? { text: ADMIN_SHARE_CLAIM_REFUSAL_TEXTS[code], tone: "error" }
    : getAdminErrorFeedback(action, error);
}
