import { ApiError, NO_RESPONSE_STATUS } from "./api-client.ts";
import { isSessionRefusal } from "./session-refusal.ts";
import type { ActionFeedback } from "./transfer-messages.ts";

export type AvatarAction = "changeBackground" | "create" | "delete" | "equip" | "save";

/** The errors that the player can understand. The keys are the messages of the server. */
const KNOWN_ERROR_TEXTS = new Map([
  ["Player not found.", "Não encontramos o seu jogador."],
  ["Saved avatar name already used.", "Você já tem um avatar salvo com este nome. Escolha outro nome."],
  ["Saved avatar not found.", "Este avatar salvo não existe mais."],
  ["Saved avatars limit reached.", "Você chegou ao limite de avatares salvos. Exclua um para guardar outro."],
]);

const REFUSED_TEXTS: Record<AvatarAction, string> = {
  changeBackground: "O servidor não aceitou este fundo. Escolha outro.",
  create: "O servidor não aceitou este nome ou este visual. Mude um deles e tente novamente.",
  delete: "Não foi possível excluir este avatar.",
  equip: "Não foi possível equipar este avatar.",
  save: "O servidor não aceitou este visual. Mude alguma opção e tente novamente.",
};

/** Without a clear answer the action may have been done. */
const UNKNOWN_RESULT_TEXTS: Record<AvatarAction, string> = {
  changeBackground: "Não foi possível confirmar a troca do fundo. Tente novamente.",
  create: "Não foi possível confirmar se o avatar foi guardado. Confira a lista antes de tentar de novo.",
  delete: "Não foi possível confirmar a exclusão. Confira a lista antes de tentar de novo.",
  equip: "Não foi possível confirmar a troca do avatar. Tente novamente.",
  save: "Não foi possível salvar agora.",
};

function getErrorText(action: AvatarAction, error: unknown): string {
  // `SessionGuard` asks for the login when the session really ended.
  if (isSessionRefusal(error)) {
    return "Não foi possível confirmar a sua sessão. Tente novamente.";
  }

  if (!(error instanceof ApiError)) {
    return UNKNOWN_RESULT_TEXTS[action];
  }

  const knownErrorText = KNOWN_ERROR_TEXTS.get(error.serverMessage ?? "");

  if (knownErrorText) {
    return knownErrorText;
  }

  if (error.status === NO_RESPONSE_STATUS) {
    return "Não foi possível falar com o servidor. Tente novamente.";
  }

  return error.status >= 400 && error.status < 500 ? REFUSED_TEXTS[action] : UNKNOWN_RESULT_TEXTS[action];
}

export function getAvatarErrorFeedback(action: AvatarAction, error: unknown): ActionFeedback {
  const errorText = getErrorText(action, error);

  return { text: action === "save" ? `${errorText} As suas mudanças continuam aqui.` : errorText, tone: "error" };
}
