import { ApiError } from "./api-client.ts";
import type { ActionFeedback } from "./transfer-messages.ts";

export type ClubManagementAction =
  | "assignRole"
  | "buyItem"
  | "claimPresidency"
  | "giveItem"
  | "removeOwnRole"
  | "removeRole"
  | "resignPresidency"
  | "setCupSquad";

/** The number of players that can have each role. The API does not send it: it is in `clubRole.ts` of the backend. */
export const CLUB_ROLE_LIMITS = { captain: 10, director: 9, vice_president: 1 };

/** The days with a round without a penalty after which the server refuses or removes a president. */
export const PRESIDENCY_INACTIVITY_ROUND_DAYS = 5;

const ALREADY_WITHOUT_ROLE_TEXT = "Este jogador não tem mais nenhum cargo.";
const CLUB_NOT_FOUND_TEXT = "Este clube não existe mais.";
const ITEM_NOT_FOUND_TEXT = "Este item não existe mais.";
const NOT_A_MEMBER_TEXT = "Você não joga mais neste clube.";
const PLAYER_NOT_FOUND_TEXT = "Não encontramos o seu jogador.";
const TARGET_NOT_A_MEMBER_TEXT = "Este jogador não está mais no clube.";
const TRY_AGAIN_TEXT = "Não foi possível fazer isso agora. Tente novamente.";
const VIP_PERMISSION_TEXT = "Só o presidente e o vice-presidente podem cuidar dos VIPs do clube.";
const ECONOMY_PERMISSION_TEXT = "Só o presidente, o vice-presidente e os diretores podem cuidar dos itens do clube.";

/** The refusals of every action. The keys are the messages of the server. */
const COMMON_ERROR_TEXTS: Record<string, string> = {
  "Actor player does not belong to this club.": NOT_A_MEMBER_TEXT,
  "Actor player not found.": PLAYER_NOT_FOUND_TEXT,
  "Club not found.": CLUB_NOT_FOUND_TEXT,
  "Player does not belong to this club.": NOT_A_MEMBER_TEXT,
  "Player not found.": PLAYER_NOT_FOUND_TEXT,
  "Target player does not belong to this club.": TARGET_NOT_A_MEMBER_TEXT,
};

const KNOWN_ERROR_TEXTS: Record<ClubManagementAction, Record<string, string>> = {
  assignRole: {
    "Actor does not have permission to assign this role.": "O seu cargo não permite dar este cargo.",
    "Cannot assign or replace the president role.": "O presidente não pode receber outro cargo.",
    "Failed to assign role to target player.": TRY_AGAIN_TEXT,
    "Role limit reached for captain.":
      `O clube já tem ${CLUB_ROLE_LIMITS.captain} capitães. Tire o cargo de um deles antes.`,
    "Role limit reached for director.":
      `O clube já tem ${CLUB_ROLE_LIMITS.director} diretores. Tire o cargo de um deles antes.`,
    "Role limit reached for vice_president.": "O clube já tem um vice-presidente. Tire o cargo dele antes.",
    "Target player already has a scheduled transfer.": "Este jogador já vai mudar de clube depois da rodada atual.",
    "Target player already has this role.": "Este jogador já tem este cargo.",
  },
  buyItem: {
    "Actor does not have permission to manage VIP items.": VIP_PERMISSION_TEXT,
    "Actor does not have permission to manage club economy.": ECONOMY_PERMISSION_TEXT,
    "Club does not have enough coins.": "O clube não tem moedas suficientes para esta compra.",
    "Store item cannot be purchased with club coins.": "Este item não é vendido por moedas.",
    "Store item does not have a coin price.": "Este item não é vendido por moedas.",
    "Store item is not available in store.": "Este item não está mais à venda.",
    "Store item not found.": ITEM_NOT_FOUND_TEXT,
    "Unable to complete club item purchase.": TRY_AGAIN_TEXT,
  },
  claimPresidency: {
    "Club already has a president.": "O clube já tem um presidente.",
    "Player already has a scheduled transfer.":
      "Você já tem uma transferência marcada, então não pode assumir a presidência.",
    "Player has been inactive for too many days with rounds to claim presidency.":
      `Você passou ${PRESIDENCY_INACTIVITY_ROUND_DAYS} dias com rodada sem bater um pênalti. Bata um pênalti para poder assumir a presidência.`,
    "Player needs an active VIP to claim presidency.": "Você precisa de um VIP ativo para assumir a presidência.",
    "Unable to assign presidency role.": TRY_AGAIN_TEXT,
  },
  giveItem: {
    "Actor does not have permission to manage VIP items.": VIP_PERMISSION_TEXT,
    "Actor does not have permission to manage club economy.": ECONOMY_PERMISSION_TEXT,
    "Club does not have enough item quantity.": "O clube não tem mais essa quantidade do item, ou uma parte dela venceu.",
    "Item not found.": ITEM_NOT_FOUND_TEXT,
    "Unable to update club item quantity.": TRY_AGAIN_TEXT,
  },
  removeOwnRole: {
    "Cannot remove president role.": "Você é o presidente. Para sair do cargo, deixe a presidência.",
    "Failed to remove target role.": TRY_AGAIN_TEXT,
    "Target player already has default role.": "Você não tem mais nenhum cargo.",
  },
  removeRole: {
    "Actor does not have permission to remove this role.": "O seu cargo não permite tirar este cargo.",
    "Cannot remove president role.": "Ninguém pode tirar o cargo do presidente.",
    "Failed to remove target role.": TRY_AGAIN_TEXT,
    "Target player already has default role.": ALREADY_WITHOUT_ROLE_TEXT,
    "Use the self role removal flow for your own role.": "Para sair do seu cargo, use \"Deixar o cargo\".",
  },
  resignPresidency: {
    "Only the current president can make presidency available.": "Você não é mais o presidente do clube.",
    "Unable to remove president role.": TRY_AGAIN_TEXT,
  },
  setCupSquad: {
    "Actor does not have permission to manage the cup squad.":
      "Só o presidente e o vice-presidente podem mudar a escalação.",
    "Competition does not use squads.": "Esta copa não tem escalação.",
    "Competition not found.": "Esta copa não existe mais.",
    "Cup squad cannot be changed while the club is playing.":
      "A escalação não pode mudar enquanto o clube está jogando. Tente de novo quando a partida terminar.",
    "Cup squad has duplicate players.": "A escalação tem um jogador repetido.",
    "Cup squad has players that do not belong to this club.":
      "Um dos escalados não está mais no clube. Confira a escalação e salve de novo.",
    "Cup squad has too many players.": "A escalação tem jogadores demais.",
  },
};

/** Without a clear answer the action may have been done, so the player must not just try again. */
const UNKNOWN_RESULT_TEXTS: Record<ClubManagementAction, string> = {
  assignRole: "Não foi possível confirmar a troca de cargo. Confira os cargos antes de tentar de novo.",
  buyItem: "Não foi possível confirmar a compra. Confira as movimentações do clube antes de tentar de novo.",
  claimPresidency: "Não foi possível confirmar se você assumiu a presidência. Confira os cargos antes de tentar de novo.",
  giveItem: "Não foi possível confirmar a entrega do item. Confira as movimentações do clube antes de tentar de novo.",
  removeOwnRole: "Não foi possível confirmar a sua saída do cargo. Confira os cargos antes de tentar de novo.",
  removeRole: "Não foi possível confirmar a retirada do cargo. Confira os cargos antes de tentar de novo.",
  resignPresidency: "Não foi possível confirmar a sua saída da presidência. Confira os cargos antes de tentar de novo.",
  setCupSquad: "Não foi possível confirmar a escalação. Confira os escalados antes de tentar de novo.",
};

export function getClubManagementErrorFeedback(action: ClubManagementAction, error: unknown): ActionFeedback {
  if (error instanceof ApiError && error.status === 401) {
    return { text: "Sua sessão terminou. Entre novamente.", tone: "error" };
  }

  const knownErrorText = new Map(Object.entries({ ...COMMON_ERROR_TEXTS, ...KNOWN_ERROR_TEXTS[action] })).get(
    (error instanceof ApiError && error.serverMessage) || "",
  );

  return { text: knownErrorText ?? UNKNOWN_RESULT_TEXTS[action], tone: "error" };
}
