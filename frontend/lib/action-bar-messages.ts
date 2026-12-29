import type { GameplayState, GoalFeedback } from "../stores/gameplayStore.ts";
import type { SocketConnectionError, SocketConnectionStatus } from "../stores/socketConnectionStore.ts";
import { formatCooldown } from "./cooldown-countdown.ts";
import type { ManualGoalActionType } from "./socket-events.ts";

export type ActionBarMessage = {
  text: string;
  tone: "goal" | "neutral";
};

const GOAL_TEXTS: Record<ManualGoalActionType, string> = {
  free_kick: "GOL de falta!",
  penalty: "GOL de pênalti!",
  trail: "GOL de tiki-taka!",
};

const NO_GOAL_TEXT = "Não foi gol desta vez.";
const FAILURE_TEXT = "Não foi possível fazer a jogada agora. Tente novamente.";
const NO_MATCH_TEXT = "Nenhuma partida em andamento agora.";

/** For the bar, and for a scene that shows the result with the same words. */
export function getResultText(actionType: ManualGoalActionType, isGoal: boolean): string {
  return isGoal ? GOAL_TEXTS[actionType] : NO_GOAL_TEXT;
}

export function getFeedbackMessage({ actionType, outcome }: GoalFeedback): ActionBarMessage {
  switch (outcome.status) {
  case "scored":
    return { text: getResultText(actionType, true), tone: "goal" };
  case "missed":
    return { text: getResultText(actionType, false), tone: "neutral" };
  case "cooldown":
    return { text: `Aguarde ${formatCooldown(outcome.ttlRemainingSeconds)} para tentar de novo.`, tone: "neutral" };
  case "cooldown_unavailable":
    return { text: "Jogada indisponível agora. Tente novamente em instantes.", tone: "neutral" };
  case "match_not_in_progress":
    return { text: NO_MATCH_TEXT, tone: "neutral" };
  case "offline":
    return { text: "Você estava fora de campo. Voltando ao jogo...", tone: "neutral" };
  case "timeout":
    return { text: "O servidor demorou para responder. A jogada pode ter sido contada.", tone: "neutral" };
  case "connection_lost":
    return { text: "A conexão caiu antes da resposta. A jogada pode ter sido contada.", tone: "neutral" };
  case "error":
  case "not_sent":
    return { text: FAILURE_TEXT, tone: "neutral" };
  }
}

/** What the action bar says: the connection first, then the last result, then why the player cannot act. */
export function getActionBarMessage(
  gameplay: GameplayState,
  connection: { lastError: SocketConnectionError | null; status: SocketConnectionStatus },
): ActionBarMessage | null {
  if (connection.status === "disconnected") {
    return null;
  }

  if (connection.status !== "connected") {
    return { text: connection.lastError ? "Reconectando..." : "Conectando...", tone: "neutral" };
  }

  if (gameplay.feedback) {
    return getFeedbackMessage(gameplay.feedback);
  }

  if (!gameplay.isCooldownCurrent || gameplay.currentMatch === undefined) {
    return { text: "Carregando...", tone: "neutral" };
  }

  if (gameplay.currentMatch?.status !== "in_progress") {
    return { text: NO_MATCH_TEXT, tone: "neutral" };
  }

  return gameplay.isAutoGoalActive ? null : { text: "Entrando em campo...", tone: "neutral" };
}
