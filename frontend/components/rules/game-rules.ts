export type GameRulesSection = {
  rules: string[];
  title: string;
};

/** What the backend really applies. Check it there before changing a rule or a number here. */
export const gameRulesSections: GameRulesSection[] = [
  {
    title: "Gols e VIP",
    rules: [
      "Pênalti, falta e tiki-taka: você pode tentar cada um a cada 10 minutos, com o seu clube em campo.",
      "Gol automático: sai um a cada 10 minutos enquanto você está online e o seu clube está em campo.",
      "Com VIP ativo, todas essas esperas caem para 5 minutos. Ao ativar o VIP, a espera em andamento que passar de 5 minutos também cai para 5.",
      "O VIP guardado no inventário não gasta tempo. Ativar outro VIP soma o tempo dele ao que você ainda tem.",
      "Cada gol de pênalti rende 10 moedas, de falta 15 e de tiki-taka 25. O gol automático não rende moedas.",
      "Se você fica offline, as esperas recomeçam do início quando você volta.",
    ],
  },
  {
    title: "Rodadas e temporada",
    rules: [
      "Cada rodada começa às 19:00 (Brasília) e dura 24 horas. Todos os jogos dela acontecem ao mesmo tempo.",
      "Cada rodada é de um só campeonato: a liga ou uma das copas. As finais das copas ficam para o fim da temporada.",
      "Quando há uma pausa na temporada, não há rodada naquele dia e as seguintes são adiadas.",
    ],
  },
  {
    title: "Liga Brazucagol",
    rules: [
      "São 4 divisões (Séries A, B, C e D) com 20 clubes cada. Em cada divisão, todos se enfrentam em turno e returno, em 38 rodadas.",
      "A vitória vale 3 pontos e o empate vale 1. O desempate é pelo saldo de gols e, depois, pelos gols marcados.",
      "No fim da temporada, os 4 primeiros das Séries B, C e D sobem de divisão, e os 4 últimos das Séries A, B e C caem.",
    ],
  },
  {
    title: "Copa do Brasil e Copa Brazuca",
    rules: [
      "Os 80 clubes disputam as duas copas, em mata-mata de jogo único com chaves sorteadas. 48 clubes entram direto na 2ª fase.",
      "Quando um jogo de copa termina empatado, o vencedor é decidido no cara ou coroa.",
      "Os clubes que perdem as semifinais disputam o 3º lugar na mesma rodada da final.",
      "Na Copa Brazuca, o presidente ou o vice-presidente escala até 11 jogadores, e só os gols deles somam ao placar do clube. Sem escalação, nenhum gol soma.",
      "A escalação não pode mudar enquanto o clube joga pela Copa Brazuca. O gol de quem não foi escalado ainda conta para o próprio jogador.",
    ],
  },
  {
    title: "Prêmios",
    rules: [
      "Os artilheiros da hora (top 3), da rodada (top 10) e da temporada (top 10) ganham moedas e VIP. Quem empata em gols recebe o prêmio da mesma colocação.",
      "Os 4 primeiros de cada divisão da liga e os 3 primeiros de cada copa rendem moedas e VIPs ao clube. Na liga, cada vitória e cada empate também rendem um bônus.",
      "As moedas vão para o caixa do clube, e os VIPs para o inventário do clube. O presidente e o vice-presidente distribuem os VIPs aos jogadores.",
      "Os valores estão na página Premiações.",
    ],
  },
];
