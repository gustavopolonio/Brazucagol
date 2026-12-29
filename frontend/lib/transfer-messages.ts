import { ApiError } from "./api-client.ts";

/** What the screen says after an action of the player. */
export type ActionFeedback = {
  text: string;
  tone: "error" | "success";
};

export type TransferAction = "accept" | "cancel" | "create" | "deny" | "switchClub";

const PLAYER_NOT_FOUND_TEXT = "Não encontramos o seu jogador.";
const PROPOSAL_NOT_OPEN_TEXT = "Esta proposta não está mais aberta.";
const PROPOSAL_NOT_YOURS_TEXT = "Esta proposta não é para o seu jogador.";
const SCHEDULED_TRANSFER_TEXT = "Você já tem uma transferência marcada para depois da rodada atual.";
const TRY_AGAIN_TEXT = "Não foi possível fazer a transferência agora. Tente novamente.";
const WITHOUT_CLUB_PASS_TEXT = "O seu clube não tem mais Passes de Transferência.";
const WITHOUT_PASS_TEXT = "Você não tem mais Passes de Transferência.";

/** The errors that the player can understand. The keys are the messages of the server. */
const KNOWN_ERROR_TEXTS: Record<TransferAction, Record<string, string>> = {
  accept: {
    "Only proposal target player can accept this transfer.": PROPOSAL_NOT_YOURS_TEXT,
    "Player not found.": PLAYER_NOT_FOUND_TEXT,
    "Target player already has a scheduled transfer.": SCHEDULED_TRANSFER_TEXT,
    "Target player does not belong to original club anymore.":
      "Você mudou de clube depois que esta proposta foi feita, então ela não vale mais.",
    "Transfer proposal is already resolved.": PROPOSAL_NOT_OPEN_TEXT,
    "Transfer proposal is expired.": "O prazo desta proposta acabou.",
    "Transfer proposal not found.": PROPOSAL_NOT_OPEN_TEXT,
    "Unable to leave current club.": TRY_AGAIN_TEXT,
    "Unable to resolve transfer proposal as accepted.": TRY_AGAIN_TEXT,
    "Unable to schedule club transfer.": TRY_AGAIN_TEXT,
  },
  cancel: {
    "Actor does not have permission to cancel transfer proposals.":
      "Só o presidente e o vice-presidente podem cancelar propostas do clube.",
    "Actor player not found.": PLAYER_NOT_FOUND_TEXT,
    "Only the proposer club can cancel this transfer.": "Esta proposta é de outro clube.",
    "Transfer proposal is already resolved.": "Esta proposta já foi respondida, cancelada ou expirou.",
    "Transfer proposal not found.": PROPOSAL_NOT_OPEN_TEXT,
  },
  create: {
    "Actor cannot propose transfer to itself.": "Você não pode enviar uma proposta para você mesmo.",
    "Actor cannot propose transfer to own club.": "Este jogador já é do seu clube.",
    "Actor does not have permission to propose transfers.":
      "Só o presidente e o vice-presidente podem enviar propostas.",
    "Actor player does not belong to any club.": "Você precisa de um clube para enviar propostas.",
    "Actor player not found.": PLAYER_NOT_FOUND_TEXT,
    "Club already has a pending transfer proposal for this player.":
      "O seu clube já tem uma proposta aberta para este jogador.",
    "Club does not have enough transfer pass items.": WITHOUT_CLUB_PASS_TEXT,
    "Provided item is not a transfer pass.": WITHOUT_CLUB_PASS_TEXT,
    "Target player already has a scheduled transfer.": "Este jogador já vai mudar de clube depois da rodada atual.",
    "Target player does not belong to any club.": "Este jogador não está em nenhum clube.",
    "Target player not found.": "Este jogador não existe mais.",
    "Transfer pass item not found.": WITHOUT_CLUB_PASS_TEXT,
  },
  deny: {
    "Only proposal target player can deny this transfer.": PROPOSAL_NOT_YOURS_TEXT,
    "Player not found.": PLAYER_NOT_FOUND_TEXT,
    "Transfer proposal is already resolved.": PROPOSAL_NOT_OPEN_TEXT,
    "Transfer proposal not found.": PROPOSAL_NOT_OPEN_TEXT,
  },
  switchClub: {
    "Destination club not found.": "Este clube não existe mais. Escolha outro.",
    "Player already belongs to destination club.": "Você já joga neste clube.",
    "Player already has a scheduled transfer.": SCHEDULED_TRANSFER_TEXT,
    "Player does not belong to any club.": "Você precisa estar em um clube para trocar de time.",
    "Player does not have enough transfer pass items.": WITHOUT_PASS_TEXT,
    "Player not found.": PLAYER_NOT_FOUND_TEXT,
    "Transfer proposal is already resolved.": TRY_AGAIN_TEXT,
    "Unable to consume transfer pass item.": WITHOUT_PASS_TEXT,
    "Unable to leave current club.": TRY_AGAIN_TEXT,
    "Unable to schedule club transfer.": TRY_AGAIN_TEXT,
  },
};

/** Without a clear answer the action may have been done, so the player must not just try again. */
const UNKNOWN_RESULT_TEXTS: Record<TransferAction, string> = {
  accept: "Não foi possível confirmar se a proposta foi aceita. Confira o seu clube antes de tentar de novo.",
  cancel: "Não foi possível confirmar o cancelamento da proposta. Tente novamente.",
  create: "Não foi possível confirmar o envio da proposta. Confira os passes do clube antes de tentar de novo.",
  deny: "Não foi possível confirmar a recusa da proposta. Confira a lista antes de tentar de novo.",
  switchClub: "Não foi possível confirmar a troca de time. Confira o seu clube e os seus passes antes de tentar de novo.",
};

export function getTransferErrorFeedback(action: TransferAction, error: unknown): ActionFeedback {
  if (error instanceof ApiError && error.status === 401) {
    return { text: "Sua sessão terminou. Entre novamente.", tone: "error" };
  }

  const knownErrorText = new Map(Object.entries(KNOWN_ERROR_TEXTS[action])).get(
    (error instanceof ApiError && error.serverMessage) || "",
  );

  return { text: knownErrorText ?? UNKNOWN_RESULT_TEXTS[action], tone: "error" };
}

/** `takesEffectNextRound` is `null` when the server did not say when the player moves. */
export function getTransferredFeedback(clubName: string, takesEffectNextRound: boolean | null): ActionFeedback {
  switch (takesEffectNextRound) {
  case true:
    return {
      text: `Transferência para ${clubName} marcada! Você joga pelo clube atual até a rodada terminar.`,
      tone: "success",
    };

  case false:
    return { text: `Transferência feita! Seu clube agora é ${clubName}.`, tone: "success" };

  case null:
    return { text: `Transferência para ${clubName} confirmada!`, tone: "success" };
  }
}
