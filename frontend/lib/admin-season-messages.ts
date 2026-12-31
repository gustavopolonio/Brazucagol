import { getAdminErrorFeedback, type SeasonAction } from "./admin-messages.ts";
import { ApiError } from "./api-client.ts";
import type { Unverified } from "./game-data-api.ts";

const ROLLOVER_BLOCK_CODE = "season_would_block_rollover";

/** Why creating or starting a season by hand can be a mistake. Shown before sending `skipRollover`. */
export const ROLLOVER_BLOCK_TEXT =
  "O jogo cria cada temporada sozinho quando a anterior termina, com os acessos, os rebaixamentos, a liga e as copas que se repetem. Uma temporada feita à mão toma o lugar de uma dessas: na passagem entre as duas, nenhum clube sobe nem cai de divisão. Se outra temporada foi criada por engano, apague a outra em vez de continuar.";

/** The refusals of `backend/src/services/seasonAdministrationError.ts` and of the rollover, by code. */
const REFUSAL_TEXTS: Record<string, string> = {
  already_rolled_over: "A próxima temporada já foi criada.",
  cup_already_started:
    "A copa já começou e os gols dela foram contados com a regra de escalação atual, então essa regra não pode mais mudar. As outras ainda podem.",
  cup_prizes_already_paid: "Os prêmios desta copa já foram pagos, então as regras dela não podem mais mudar.",
  invalid_clubs: "A lista de clubes não é mais válida: um deles pode ter sido desativado. Confira os clubes e veja a prévia de novo.",
  invalid_cup_rules: "O servidor não aceitou as regras desta copa. Confira o nome, os prêmios e a escalação.",
  invalid_season_name: "O nome precisa ter dois anos seguidos, como 2026/2027.",
  later_season_exists: "Já existe uma temporada mais nova, criada à mão. Enquanto ela existir, a próxima não pode ser criada a partir desta.",
  matches_not_finished: "Esta temporada ainda tem partidas para terminar.",
  rewards_not_paid: "Esta temporada ainda tem prêmios para pagar. Eles são pagos sozinhos: espere alguns minutos e tente de novo.",
  season_already_has_cup: "Esta temporada já tem uma copa com este nome.",
  season_already_has_league: "Esta temporada já tem uma liga.",
  season_already_rolled_over:
    "A próxima temporada já foi criada, então as regras desta copa não podem mais mudar. Edite as copas da próxima temporada.",
  season_already_scheduled:
    "Esta temporada já tem datas, então nada pode ser criado nem apagado nela. Cancele o início primeiro.",
  season_created_by_rollover:
    "Esta temporada foi criada pela virada automática, com os acessos e rebaixamentos da anterior. Apagar a temporada ou a liga perderia isso, então só as copas podem ser apagadas.",
  season_dates_overlap: "Com esta data, a temporada seria jogada ao mesmo tempo que outra. Escolha outro dia.",
  season_has_payouts: "Esta temporada já pagou prêmios, então nada nela pode ser apagado.",
  season_name_taken: "Já existe uma temporada com este nome.",
  season_not_ended: "Esta temporada ainda não terminou.",
  season_not_found: "Esta temporada não existe mais.",
  season_not_scheduled: "O início desta temporada já tinha sido cancelado.",
  season_rounds_already_started: "A primeira rodada desta temporada já começou, então isto não pode mais ser feito.",
  season_without_matches: "Esta temporada não tem partidas.",
  season_without_single_league: "A temporada precisa ter exatamente uma liga. Crie a liga primeiro.",
  [ROLLOVER_BLOCK_CODE]: ROLLOVER_BLOCK_TEXT,
  start_in_past: "A primeira rodada começaria no passado. As rodadas começam às 19:00 (Brasília): escolha outro dia.",
};

function getRefusalCode(error: unknown): string | null {
  const code = error instanceof ApiError ? (error.responseBody as Unverified<{ error: string }>)?.error : null;

  return typeof code === "string" ? code : null;
}

/** The server only accepts it with `skipRollover`. */
export function isRolloverBlock(error: unknown): boolean {
  return getRefusalCode(error) === ROLLOVER_BLOCK_CODE;
}

function getRefusalText(action: SeasonAction, error: unknown): string | null {
  const code = getRefusalCode(error);

  if (code === "unexpected_clubs_count") {
    return action === "createCup"
      ? "Uma copa precisa de 2 a 128 clubes, e o número de clubes ativos do jogo é outro. Escolha os clubes da copa."
      : "A liga precisa de exatamente 80 clubes ativos, 20 em cada divisão, e o jogo tem outro número.";
  }

  if (code !== null && Object.hasOwn(REFUSAL_TEXTS, code)) {
    return REFUSAL_TEXTS[code];
  }

  return error instanceof ApiError && error.status === 409
    ? "O servidor recusou, porque a temporada mudou. Confira a lista antes de tentar de novo."
    : null;
}

/** Why an action that was confirmed was not done, or that nobody knows if it was. */
export function getSeasonErrorText(action: SeasonAction, error: unknown): string {
  return getRefusalText(action, error) ?? getAdminErrorFeedback(action, error).text;
}

/** Why there is no preview. A preview never saves anything, so it can always be asked again. */
export function getSeasonPreviewErrorText(action: SeasonAction, error: unknown): string {
  const refusalText = getRefusalText(action, error);

  if (refusalText !== null) {
    return refusalText;
  }

  return error instanceof ApiError && [400, 401, 403, 404].includes(error.status)
    ? getAdminErrorFeedback(action, error).text
    : "Não foi possível carregar a prévia. Nada foi salvo.";
}
