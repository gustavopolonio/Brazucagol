"use client";

import { useState } from "react";
import { Award, Building2, Target } from "lucide-react";

import { AwardActionButton } from "@/components/awards/AwardActionButton";
import { AwardsSection } from "@/components/awards/AwardsSection";
import { AwardsTable } from "@/components/awards/AwardsTable";
import { HighlightCard } from "@/components/awards/HighlightCard";
import {
  type AwardModalKey,
  clubCupAwards,
  clubLeagueAwards,
  playerAwardCompetitions,
  playerRecordHighlights,
} from "@/components/awards/awards-data";
import { SeasonRecords } from "@/components/awards/SeasonRecords";
import { PanelCard } from "@/components/layout/PanelCard";
import { Modal } from "@/components/ui/Modal";
import { SERVER_URL } from "@/lib/server-url";

export function AwardsPage() {
  const [selectedAwardModal, setSelectedAwardModal] = useState<AwardModalKey | null>(null);

  function closeAwardModal() {
    setSelectedAwardModal(null);
  }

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
        <div className="space-y-6">
          <AwardsSection
            description="Os prêmios abaixo vão direto para o jogador e recompensam os principais artilheiros do jogo. Quem empata em gols recebe o prêmio da mesma colocação."
            icon={Target}
            title="Premiações dos jogadores"
          >
            <div className="grid gap-4 lg:grid-cols-3">
              <AwardActionButton
                onClick={() => setSelectedAwardModal("hour")}
                title="Top da hora"
              />
              <AwardActionButton
                onClick={() => setSelectedAwardModal("round")}
                title="Top da rodada"
              />
              <AwardActionButton
                onClick={() => setSelectedAwardModal("season")}
                title="Top da temporada"
              />
            </div>

            <div className="mt-5 grid gap-4 lg:grid-cols-2">
              {playerRecordHighlights.map((highlight) => (
                <HighlightCard
                  coins={highlight.coins}
                  key={highlight.title}
                  title={highlight.title}
                  vipReward={highlight.vipReward}
                />
              ))}
            </div>

            {SERVER_URL ? <SeasonRecords /> : null}
          </AwardsSection>

          <AwardsSection
            description="As moedas vão para o caixa do clube e os VIPs para o inventário do clube, de onde o presidente e o vice-presidente distribuem aos jogadores."
            icon={Building2}
            title="Premiações dos clubes"
          >
            <div className="grid items-start gap-6 md:grid-cols-[auto_1fr]">
              <AwardActionButton
                onClick={() => setSelectedAwardModal("club")}
                title="Liga e Copas"
              />

              <HighlightCard
                coins="1.000 moedas"
                title="Bônus por vitória na liga - cada vitória do clube rende uma premiação adicional e o empate rende metade (500 moedas e 1 VIP de 3h)"
                vipReward="1 VIP de 6h"
              />
            </div>
          </AwardsSection>
        </div>
      </main>

      <Modal
        description="Premiação individual para os top 3 artilheiros de cada hora."
        onClose={closeAwardModal}
        open={selectedAwardModal === "hour"}
        title="Top da hora"
      >
        <AwardsTable competitions={[playerAwardCompetitions[0]]} emptyVipLabel="-" />
      </Modal>

      <Modal
        description="Premiação individual para os top 10 artilheiros de cada rodada."
        onClose={closeAwardModal}
        open={selectedAwardModal === "round"}
        title="Top da rodada"
      >
        <AwardsTable competitions={[playerAwardCompetitions[1]]} emptyVipLabel="-" />
      </Modal>

      <Modal
        description="Premiação individual para os top 10 artilheiros de cada temporada, paga quando ela termina."
        onClose={closeAwardModal}
        open={selectedAwardModal === "season"}
        title="Top da temporada"
      >
        <AwardsTable competitions={[playerAwardCompetitions[2]]} emptyVipLabel="-" />
      </Modal>

      <Modal
        description="Premiação para os melhores clubes de cada campeonato. A liga paga no fim da temporada, e cada copa quando a final e a disputa de 3º lugar terminam."
        onClose={closeAwardModal}
        open={selectedAwardModal === "club"}
        title="Liga e Copas"
      >
        <div className="space-y-6">
          <AwardsTable competitions={clubLeagueAwards} showCompetitionHeader />
          <AwardsTable competitions={clubCupAwards} showCompetitionHeader />
        </div>
      </Modal>
    </PanelCard>
  );
}
