"use client";

import { useState } from "react";
import { Award, Building2, Target } from "lucide-react";

import { AwardActionButton } from "@/components/awards/AwardActionButton";
import { AwardsSection } from "@/components/awards/AwardsSection";
import { CompetitionAwardsTables, RankingAwardsTable } from "@/components/awards/AwardsTable";
import { HighlightCard } from "@/components/awards/HighlightCard";
import { toAwardsView, type AwardModalKey } from "@/components/awards/awards-view";
import { SeasonRecords } from "@/components/awards/SeasonRecords";
import { PanelCard } from "@/components/layout/PanelCard";
import { useGameRules } from "@/components/rules/useGameRules";
import { InfoBox } from "@/components/ui/InfoBox";
import { Modal } from "@/components/ui/Modal";
import { ServerDataContent } from "@/components/ui/ServerDataContent";
import type { GameRules } from "@/lib/game-rules-api";
import { SERVER_URL } from "@/lib/server-url";

const playerRankingButtons = [
  { modalKey: "hour", title: "Top da hora" },
  { modalKey: "round", title: "Top da rodada" },
  { modalKey: "season", title: "Top da temporada" },
] as const;

function Awards({ gameRules }: Readonly<{ gameRules: GameRules }>) {
  const [selectedAwardModal, setSelectedAwardModal] = useState<AwardModalKey | null>(null);
  const {
    clubCupAwards,
    clubHighlights,
    clubLeagueAwards,
    emptyCupsMessage,
    playerRankings,
    playerRecordHighlights,
    vipNotes,
  } = toAwardsView(gameRules);

  function closeAwardModal() {
    setSelectedAwardModal(null);
  }

  return (
    <>
      <div className="space-y-6">
        <AwardsSection
          description="Os prêmios abaixo vão direto para o jogador e recompensam os principais artilheiros do jogo. Quem empata em gols recebe o prêmio da mesma colocação."
          icon={Target}
          title="Premiações dos jogadores"
        >
          <div className="grid gap-4 lg:grid-cols-3">
            {playerRankingButtons.map(({ modalKey, title }) => (
              <AwardActionButton key={modalKey} onClick={() => setSelectedAwardModal(modalKey)} title={title} />
            ))}
          </div>

          <div className="mt-5 grid gap-4 lg:grid-cols-2">
            {playerRecordHighlights.map((highlight) => (
              <HighlightCard key={highlight.title} {...highlight} />
            ))}
          </div>

          {SERVER_URL ? <SeasonRecords /> : null}

          <InfoBox className="mt-5">{vipNotes.players}</InfoBox>
        </AwardsSection>

        <AwardsSection
          description="As moedas vão para o caixa do clube e os VIPs para o inventário do clube, de onde o presidente e o vice-presidente distribuem aos jogadores."
          icon={Building2}
          title="Premiações dos clubes"
        >
          <AwardActionButton onClick={() => setSelectedAwardModal("club")} title="Liga e Copas" />

          <div className="mt-5 grid gap-4 lg:grid-cols-2">
            {clubHighlights.map((highlight) => (
              <HighlightCard key={highlight.title} {...highlight} />
            ))}
          </div>

          <InfoBox className="mt-5">{vipNotes.clubs}</InfoBox>
        </AwardsSection>
      </div>

      {playerRankingButtons.map(({ modalKey, title }) => (
        <Modal
          description={playerRankings[modalKey].description}
          key={modalKey}
          onClose={closeAwardModal}
          open={selectedAwardModal === modalKey}
          title={title}
        >
          <RankingAwardsTable rows={playerRankings[modalKey].rows} />
        </Modal>
      ))}

      <Modal
        description="Premiação para os melhores clubes de cada campeonato. A liga paga no fim da temporada, e cada copa quando a final e a disputa de 3º lugar terminam."
        onClose={closeAwardModal}
        open={selectedAwardModal === "club"}
        title="Liga e Copas"
      >
        <div className="space-y-6">
          <CompetitionAwardsTables competitions={clubLeagueAwards} />
          {clubCupAwards.length > 0 ? (
            <CompetitionAwardsTables competitions={clubCupAwards} />
          ) : (
            <InfoBox>{emptyCupsMessage}</InfoBox>
          )}
        </div>
      </Modal>
    </>
  );
}

export function AwardsPage() {
  const { content, reload } = useGameRules();

  return (
    <PanelCard
      title={
        <span className="inline-flex items-center gap-2">
          <Award className="h-4 w-4" />
          Premiações
        </span>
      }
    >
      <main className="rounded-b-[18px] border border-border bg-[linear-gradient(180deg,var(--card)_0%,var(--homepage-panel-surface-soft)_100%)] px-4 pt-10 pb-4 opacity-95">
        <ServerDataContent content={content} onReload={reload}>
          {(gameRules) => <Awards gameRules={gameRules} />}
        </ServerDataContent>
      </main>
    </PanelCard>
  );
}
