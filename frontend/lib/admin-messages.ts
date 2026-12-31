import { ApiError } from "./api-client.ts";
import type { ActionFeedback } from "./transfer-messages.ts";

export type SeasonAction =
  | "cancelSeasonStart"
  | "createCup"
  | "createLeague"
  | "createSeason"
  | "deleteCup"
  | "deleteLeague"
  | "deleteSeason"
  | "editCup"
  | "rolloverSeason"
  | "startSeason";

export type PaymentAction = "creditPayment" | "resolvePaymentReview";

export type ShareClaimAction = "approveShareClaim" | "rejectShareClaim";

export type AdminAction =
  | PaymentAction
  | SeasonAction
  | ShareClaimAction
  | "deleteMessage"
  | "deleteNews"
  | "mute"
  | "saveNews"
  | "unmute";

const SEASON_NOT_FOUND_TEXT = "Esta temporada não existe mais.";

const NOT_FOUND_TEXTS: Record<AdminAction, string> = {
  approveShareClaim: "Este compartilhamento não existe mais.",
  cancelSeasonStart: SEASON_NOT_FOUND_TEXT,
  createCup: SEASON_NOT_FOUND_TEXT,
  createLeague: SEASON_NOT_FOUND_TEXT,
  createSeason: SEASON_NOT_FOUND_TEXT,
  creditPayment: "Este pedido não existe mais.",
  deleteCup: "Esta copa já tinha sido apagada.",
  deleteLeague: "Esta liga já tinha sido apagada.",
  deleteMessage: "Esta mensagem não existe neste chat ou já foi apagada.",
  deleteNews: "Esta notícia já tinha sido apagada.",
  deleteSeason: "Esta temporada já tinha sido apagada.",
  editCup: "Esta copa foi apagada, então não pode ser alterada.",
  mute: "Este jogador não existe mais.",
  rejectShareClaim: "Este compartilhamento não existe mais.",
  resolvePaymentReview: "Este pagamento não existe mais.",
  rolloverSeason: SEASON_NOT_FOUND_TEXT,
  saveNews: "Esta notícia foi apagada, então não pode ser alterada.",
  startSeason: SEASON_NOT_FOUND_TEXT,
  unmute: "Este jogador não existe mais.",
};

/** Without a clear answer the action may have been done, so the admin must not just try again. */
const UNKNOWN_RESULT_TEXTS: Record<AdminAction, string> = {
  approveShareClaim:
    "Não foi possível confirmar se o VIP foi entregue. Se o compartilhamento ainda estiver na lista, tente de novo: o VIP nunca é entregue duas vezes.",
  cancelSeasonStart: "Não foi possível confirmar se o início foi cancelado. Confira a lista antes de tentar de novo.",
  createCup: "Não foi possível confirmar se a copa foi criada. Confira a lista antes de tentar de novo.",
  createLeague: "Não foi possível confirmar se a liga foi criada. Confira a lista antes de tentar de novo.",
  createSeason: "Não foi possível confirmar se a temporada foi criada. Confira a lista antes de tentar de novo.",
  creditPayment:
    "Não foi possível confirmar se o pagamento foi creditado. Se ele ainda estiver na lista, tente de novo: o mesmo pagamento nunca é creditado duas vezes.",
  deleteCup: "Não foi possível confirmar se a copa foi apagada. Confira a lista antes de tentar de novo.",
  deleteLeague: "Não foi possível confirmar se a liga foi apagada. Confira a lista antes de tentar de novo.",
  deleteMessage: "Não foi possível confirmar se a mensagem foi apagada. Tente novamente.",
  deleteNews: "Não foi possível confirmar se a notícia foi apagada. Confira a lista antes de tentar de novo.",
  deleteSeason: "Não foi possível confirmar se a temporada foi apagada. Confira a lista antes de tentar de novo.",
  editCup: "Não foi possível confirmar se as regras foram salvas. Confira a lista antes de tentar de novo.",
  mute: "Não foi possível confirmar se o jogador foi silenciado. Tente novamente.",
  rejectShareClaim:
    "Não foi possível confirmar se o compartilhamento foi recusado. Confira a lista antes de tentar de novo.",
  resolvePaymentReview:
    "Não foi possível confirmar se o pagamento foi marcado como resolvido. Confira a lista antes de tentar de novo.",
  rolloverSeason: "Não foi possível confirmar se a próxima temporada foi criada. Confira a lista antes de tentar de novo.",
  saveNews: "Não foi possível confirmar se a notícia foi salva. Confira a lista antes de tentar de novo.",
  startSeason: "Não foi possível confirmar se o início foi marcado. Confira a lista antes de tentar de novo.",
  unmute: "Não foi possível confirmar se o jogador pode escrever de novo. Tente novamente.",
};

function getAdminErrorText(action: AdminAction, error: unknown): string {
  switch (error instanceof ApiError ? error.status : null) {
  case 400:
    return "O servidor não aceitou estes dados. Confira o que foi preenchido.";

  case 401:
    return "Sua sessão terminou. Entre novamente.";

  case 403:
    return "Esta conta não tem permissão para fazer isso.";

  case 404:
    return NOT_FOUND_TEXTS[action];

  default:
    return UNKNOWN_RESULT_TEXTS[action];
  }
}

export function getAdminErrorFeedback(action: AdminAction, error: unknown): ActionFeedback {
  return { text: getAdminErrorText(action, error), tone: "error" };
}
