import { ApiError } from "./api-client.ts";
import type { ActionFeedback } from "./transfer-messages.ts";

export type AdminAction = "deleteMessage" | "deleteNews" | "mute" | "saveNews" | "unmute";

const NOT_FOUND_TEXTS: Record<AdminAction, string> = {
  deleteMessage: "Esta mensagem não existe neste chat ou já foi apagada.",
  deleteNews: "Esta notícia já tinha sido apagada.",
  mute: "Este jogador não existe mais.",
  saveNews: "Esta notícia foi apagada, então não pode ser alterada.",
  unmute: "Este jogador não existe mais.",
};

/** Without a clear answer the action may have been done, so the admin must not just try again. */
const UNKNOWN_RESULT_TEXTS: Record<AdminAction, string> = {
  deleteMessage: "Não foi possível confirmar se a mensagem foi apagada. Tente novamente.",
  deleteNews: "Não foi possível confirmar se a notícia foi apagada. Confira a lista antes de tentar de novo.",
  mute: "Não foi possível confirmar se o jogador foi silenciado. Tente novamente.",
  saveNews: "Não foi possível confirmar se a notícia foi salva. Confira a lista antes de tentar de novo.",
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
