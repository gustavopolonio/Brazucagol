import type { CupPrizes, GameRules } from "@/lib/game-rules-api";

import { brasiliaTimeLabel } from "../../lib/brasiliaTime.ts";
import {
  formatCount,
  formatDuration,
  formatList,
  formatPrize,
  formatShortDuration,
  formatVipExpiry,
} from "./rule-format.ts";

export type GameRulesSection = {
  rules: string[];
  title: string;
};

function getGoalRules({ actions }: GameRules): string[] {
  const { cooldownSeconds, goalCoins } = actions;
  const standardCooldown = formatDuration(cooldownSeconds.standard);

  return [
    `Pênalti, falta e tiki-taka: você pode tentar cada um a cada ${standardCooldown}, com o seu clube em campo.`,
    `Gol automático: sai um a cada ${standardCooldown} enquanto você está online e o seu clube está em campo.`,
    `Cada gol de pênalti rende ${formatCount(goalCoins.penalty, "moeda", "moedas")}, de falta ${goalCoins.free_kick} e de tiki-taka ${goalCoins.trail}. O gol automático não rende moedas.`,
    "Se você fica offline, as esperas recomeçam do início quando você volta.",
  ];
}

function getVipRules({ actions, vip }: GameRules): string[] {
  const vipCooldown = formatDuration(actions.cooldownSeconds.vip);
  const { clubPrizes, playerPrizes, purchases } = vip.expiry;

  return [
    `Com VIP ativo, as esperas dos pênaltis, das faltas, do tiki-taka e do gol automático caem para ${vipCooldown}. Ao ativar o VIP, a espera em andamento que passar disso também cai para ${vipCooldown}.`,
    ...(vip.durationsSeconds.length > 0
      ? [`Cada VIP tem a sua duração: ${formatList(vip.durationsSeconds.map(formatShortDuration))}.`]
      : []),
    "O VIP guardado no inventário não gasta tempo. Ativar outro VIP soma o tempo dele ao que você ainda tem.",
    `Você pode ter no máximo ${formatDuration(vip.maxActiveSeconds)} de VIP ativo. Uma ativação que passaria disso é recusada, e o VIP continua guardado.`,
    `O VIP guardado pode vencer. Os que você ganha nos rankings e nos recordes ${formatVipExpiry(playerPrizes)}.`,
    `Os VIPs dos prêmios do clube ${formatVipExpiry(clubPrizes)}, mesmo depois de dados a um jogador. Os comprados ${formatVipExpiry(purchases)}.`,
    "Ao usar ou dar VIPs iguais, os que vencem primeiro saem primeiro.",
  ];
}

function getRoundRules({ rounds }: GameRules): string[] {
  const startTime = `${String(rounds.startHour).padStart(2, "0")}:00`;
  const durationHours = rounds.durationSeconds / (60 * 60);

  return [
    `Cada rodada começa às ${startTime} ${brasiliaTimeLabel} e dura ${formatCount(durationHours, "hora", "horas")}. Todos os jogos dela acontecem ao mesmo tempo.`,
    "Cada rodada é de um só campeonato: a liga ou uma das copas. As finais das copas ficam para o fim da temporada.",
    "Quando há uma pausa na temporada, não há rodada naquele dia e as seguintes são adiadas.",
  ];
}

function getLeagueRules({ league }: GameRules): string[] {
  const { clubsMovedPerBoundary, clubsPerDivision, divisions } = league;
  const divisionNames = divisions.map(({ name }) => name);
  // Every club plays twice against each of the others, once in each round.
  const roundsCount = (clubsPerDivision - 1) * 2;

  return [
    `São ${formatCount(divisions.length, "divisão", "divisões")} (${formatList(divisionNames)}) com ${formatCount(clubsPerDivision, "clube", "clubes")} cada. Em cada divisão, todos se enfrentam em turno e returno, em ${formatCount(roundsCount, "rodada", "rodadas")}.`,
    "A vitória vale 3 pontos e o empate vale 1. O desempate é pelo saldo de gols e, depois, pelos gols marcados.",
    `No fim da temporada, os ${clubsMovedPerBoundary} primeiros de cada divisão sobem, e os ${clubsMovedPerBoundary} últimos caem. Ninguém sobe da ${divisionNames.at(0)} nem cai da ${divisionNames.at(-1)}.`,
  ];
}

function getSeasonCupsRule({ currentSeason }: GameRules): string {
  if (!currentSeason) {
    return "Ainda não há temporada marcada, então as copas não foram definidas.";
  }

  return currentSeason.cups.length > 0
    ? `Copas da temporada ${currentSeason.name}: ${formatList(currentSeason.cups.map(({ name }) => name))}. Além das tradicionais, a administração pode criar outras, cada uma com os seus prêmios e as suas regras.`
    : `A temporada ${currentSeason.name} não tem copas.`;
}

function getSquadCupsText(cups: CupPrizes[]): string {
  const squadCupNames = cups.filter(({ usesSquads }) => usesSquads).map(({ name }) => name);

  return squadCupNames.length > 0
    ? `Na temporada atual: ${formatList(squadCupNames)}.`
    : "Nenhuma copa da temporada atual usa escalação.";
}

function getCupRules(gameRules: GameRules): string[] {
  const { emptySquadAddsClubGoals, maxPlayers } = gameRules.cupSquads;
  const squadCupsText = gameRules.currentSeason ? ` ${getSquadCupsText(gameRules.currentSeason.cups)}` : "";

  return [
    getSeasonCupsRule(gameRules),
    "Cada copa é um mata-mata de jogo único, com chaves sorteadas. Quando os clubes não completam a chave, alguns entram direto na 2ª fase.",
    "Quando um jogo de copa termina empatado, o vencedor é decidido no cara ou coroa.",
    "Os clubes que perdem as semifinais disputam o 3º lugar na mesma rodada da final.",
    `Nas copas com escalação, o presidente ou o vice-presidente escala até ${formatCount(maxPlayers, "jogador", "jogadores")}, e só os gols deles somam ao placar do clube. Sem escalação, ${emptySquadAddsClubGoals ? "todos os gols somam" : "nenhum gol soma"}.${squadCupsText}`,
    "A escalação não pode mudar enquanto o clube joga pela copa. O gol de quem não foi escalado ainda conta para o próprio jogador.",
  ];
}

function getTransferRules({ transfers }: GameRules): string[] {
  const { initialPassQuantity, proposalLifetimeSeconds } = transfers;
  const initialPassText = initialPassQuantity > 0
    ? ` Cada jogador novo começa com ${formatCount(initialPassQuantity, "passe grátis", "passes grátis")}.`
    : "";

  return [
    `Para trocar de clube, você usa um passe de transferência, que não vence.${initialPassText}`,
    `Um clube também pode usar um passe dele para propor a sua contratação. Você tem ${formatDuration(proposalLifetimeSeconds)} para responder. Se você recusa ou não responde, o passe volta para o clube.`,
    "Se o seu clube está em campo, a troca só acontece quando a rodada termina.",
  ];
}

function getPrizeRules({ league, rankings }: GameRules): string[] {
  return [
    `Os artilheiros da hora (top ${rankings.hour.length}), da rodada (top ${rankings.round.length}) e da temporada (top ${rankings.season.length}) ganham moedas e VIP. Quem empata em gols recebe o prêmio da mesma colocação.`,
    "Os primeiros colocados de cada divisão da liga rendem moedas e VIPs ao clube. Cada copa tem os seus próprios prêmios, e pode não ter nenhum.",
    `Na liga, cada vitória rende ao clube ${formatPrize(league.winBonus)}, e cada empate, ${formatPrize(league.drawBonus)}.`,
    "As moedas vão para o caixa do clube, e os VIPs para o inventário do clube. O presidente e o vice-presidente distribuem os VIPs aos jogadores.",
    "Os valores estão na página Premiações.",
  ];
}

/** The text is of this app, and every number and cup comes from the server. */
export function getGameRulesSections(gameRules: GameRules): GameRulesSection[] {
  return [
    { rules: getGoalRules(gameRules), title: "Gols" },
    { rules: getVipRules(gameRules), title: "VIP" },
    { rules: getRoundRules(gameRules), title: "Rodadas e temporada" },
    { rules: getLeagueRules(gameRules), title: "Liga Brazucagol" },
    { rules: getCupRules(gameRules), title: "Copas" },
    { rules: getTransferRules(gameRules), title: "Transferências" },
    { rules: getPrizeRules(gameRules), title: "Prêmios" },
  ];
}
