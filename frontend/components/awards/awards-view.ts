import type { CupPrizes, GameRules, PlacementPrize, Prize, SeasonRecordPrize } from "@/lib/game-rules-api";

import { formatCoins, formatDuration, formatVipExpiry, formatVips } from "../rules/rule-format.ts";

const NO_PRIZE_LABEL = "-";

export type AwardPlacement = {
  coins: string;
  placement: string;
  vipReward: string;
};

export type AwardCompetition = {
  id: string;
  /** Empty when the competition pays nothing. */
  rows: AwardPlacement[];
  subtitle: string;
  title: string;
};

export type AwardHighlight = {
  coins: string;
  title: string;
  vipReward: string;
};

export type AwardModalKey = "club" | "hour" | "round" | "season";

const recordTitleByType: Record<SeasonRecordPrize["type"], string> = {
  hour_goals: "Recorde da hora na temporada atual - pago no fim da temporada",
  round_goals: "Recorde da rodada na temporada atual - pago no fim da temporada",
};

function toPrizeLabels(prize: Prize): { coins: string; vipReward: string } {
  return { coins: formatCoins(prize) ?? NO_PRIZE_LABEL, vipReward: formatVips(prize) ?? NO_PRIZE_LABEL };
}

export function toAwardPlacements(prizes: PlacementPrize[]): AwardPlacement[] {
  return prizes.map((prize) => ({ ...toPrizeLabels(prize), placement: `${prize.placement}º` }));
}

function toCupAward({ id, name, prizes, usesSquads }: CupPrizes): AwardCompetition {
  return {
    id,
    rows: toAwardPlacements(prizes),
    subtitle: usesSquads ? "Copa com escalação" : "Copa",
    title: name,
  };
}

export type AwardsView = {
  clubCupAwards: AwardCompetition[];
  clubHighlights: AwardHighlight[];
  clubLeagueAwards: AwardCompetition[];
  /** Says why there are no cups. Only shown when `clubCupAwards` is empty. */
  emptyCupsMessage: string;
  playerRankings: Record<Exclude<AwardModalKey, "club">, { description: string; rows: AwardPlacement[] }>;
  playerRecordHighlights: AwardHighlight[];
  vipNotes: { clubs: string; players: string };
};

export function toAwardsView({ currentSeason, league, rankings, seasonRecords, vip }: GameRules): AwardsView {
  return {
    clubCupAwards: (currentSeason?.cups ?? []).map(toCupAward),
    clubHighlights: [
      { ...toPrizeLabels(league.winBonus), title: "Bônus por vitória na liga" },
      { ...toPrizeLabels(league.drawBonus), title: "Bônus por empate na liga, para cada clube" },
    ],
    clubLeagueAwards: league.divisions.map(({ name, number, prizes }) => ({
      id: String(number),
      rows: toAwardPlacements(prizes),
      subtitle: "Liga Brazucagol",
      title: name,
    })),
    emptyCupsMessage: currentSeason
      ? `A temporada ${currentSeason.name} não tem copas.`
      : "Ainda não há temporada marcada, então as copas não foram definidas.",
    playerRankings: {
      hour: {
        description: `Premiação individual para os top ${rankings.hour.length} artilheiros de cada hora.`,
        rows: toAwardPlacements(rankings.hour),
      },
      round: {
        description: `Premiação individual para os top ${rankings.round.length} artilheiros de cada rodada.`,
        rows: toAwardPlacements(rankings.round),
      },
      season: {
        description: `Premiação individual para os top ${rankings.season.length} artilheiros de cada temporada, paga quando ela termina.`,
        rows: toAwardPlacements(rankings.season),
      },
    },
    playerRecordHighlights: seasonRecords.map((record) => ({
      ...toPrizeLabels(record),
      title: recordTitleByType[record.type],
    })),
    vipNotes: {
      clubs: `Os VIPs dos prêmios do clube ${formatVipExpiry(vip.expiry.clubPrizes)}, mesmo depois de dados a um jogador.`,
      players: `Os VIPs destes prêmios ${formatVipExpiry(vip.expiry.playerPrizes)}. Você pode ter no máximo ${formatDuration(vip.maxActiveSeconds)} de VIP ativo.`,
    },
  };
}
