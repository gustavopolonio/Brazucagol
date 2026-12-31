"use client";

import { useState } from "react";
import { ArrowLeftRight, CircleDollarSign, Trophy } from "lucide-react";

import { PanelCard } from "@/components/layout/PanelCard";
import { CoinPurchaseModal } from "@/components/store/CoinPurchaseModal";
import {
  getRoleLossText,
  getSwitchClubBlockText,
  getTransferPassBlockText,
  type ClubOption,
  type SwitchClubData,
  type TransferPassOffer,
} from "@/components/switch-club/switch-club-view";
import { BUY_PASS_ACTION_ID, SWITCH_CLUB_ACTION_ID, useSwitchClub } from "@/components/switch-club/useSwitchClub";
import { ActionFeedbackBox } from "@/components/ui/ActionFeedbackBox";
import { Button } from "@/components/ui/Button";
import { ClubCrest } from "@/components/ui/ClubCrest";
import { ConfirmationModal } from "@/components/ui/ConfirmationModal";
import { InfoBox } from "@/components/ui/InfoBox";
import { Select } from "@/components/ui/Select";
import { ServerDataContent } from "@/components/ui/ServerDataContent";
import type { CoinStoreItem } from "@/lib/store-api";

export function SwitchClubPage() {
  const { buyTransferPass, content, feedback, reload, runningActionId, switchClub } = useSwitchClub();

  return (
    <PanelCard
      title={
        <span className="inline-flex items-center gap-2">
          <ArrowLeftRight className="h-4 w-4" />
          Trocar time
        </span>
      }
    >
      <main className="rounded-b-[18px] border border-border bg-[linear-gradient(180deg,var(--card)_0%,var(--homepage-panel-surface-soft)_100%)] px-4 pt-10 pb-4 opacity-95">
        <section className="overflow-hidden rounded-[28px] border border-[var(--homepage-panel-border)] bg-[linear-gradient(180deg,rgba(255,255,255,0.98)_0%,rgba(245,245,245,0.98)_100%)] shadow-[0_20px_38px_rgba(73,54,20,0.12)]">
          <div className="border-b border-[var(--homepage-panel-divider)] bg-[linear-gradient(135deg,rgba(132,212,0,0.18)_0%,rgba(78,182,255,0.16)_100%)] px-5 py-5 md:px-7">
            <p className="text-sm font-semibold text-[var(--homepage-panel-text)] md:text-base">
              Escolha um novo clube para jogar.
            </p>
          </div>

          <div className="space-y-5 px-3 py-3 md:px-5 md:py-5">
            {feedback ? <ActionFeedbackBox feedback={feedback} /> : null}

            <ServerDataContent content={content} onReload={reload}>
              {(switchClubData) =>
                switchClubData.clubs.length > 0 ? (
                  <SwitchClubForm
                    {...switchClubData}
                    onBuyTransferPass={buyTransferPass}
                    onReload={reload}
                    onSwitchClub={switchClub}
                    runningActionId={runningActionId}
                  />
                ) : (
                  <InfoBox>Nenhum clube disponível.</InfoBox>
                )
              }
            </ServerDataContent>
          </div>
        </section>
      </main>
    </PanelCard>
  );
}

function SwitchClubForm({
  clubs,
  currentClub,
  currentClubRole,
  nextClubName,
  onBuyTransferPass,
  onReload,
  onSwitchClub,
  runningActionId,
  transferPassesCount,
  transferPassOffer,
}: Readonly<
  SwitchClubData & {
    onBuyTransferPass: (item: CoinStoreItem, quantity: number) => void;
    onReload: () => void;
    onSwitchClub: (club: ClubOption) => void;
    runningActionId: string | null;
  }
>) {
  const [chosenClubId, setChosenClubId] = useState<string | null>(null);
  const [isTransferConfirmationOpen, setIsTransferConfirmationOpen] = useState(false);
  const selectedClubId = chosenClubId ?? currentClub?.id ?? "";
  const selectedClub = clubs.find((club) => club.id === selectedClubId);
  const isBusy = runningActionId !== null;
  const blockText = getSwitchClubBlockText({ currentClub, nextClubName });
  const roleLossText = getRoleLossText(currentClubRole);
  const canSwitchClub =
    selectedClub !== undefined &&
    selectedClubId !== currentClub?.id &&
    transferPassesCount > 0 &&
    !blockText &&
    !isBusy;

  function handleConfirmTransfer() {
    setIsTransferConfirmationOpen(false);

    if (selectedClub) {
      onSwitchClub(selectedClub);
    }
  }

  return (
    <div>
      {blockText ? <InfoBox className="mb-5">{blockText}</InfoBox> : null}

      <div className="flex items-end justify-between gap-4 max-sm:flex-col max-sm:items-stretch">
        <label className="block min-w-0 flex-1">
          <span className="mb-2 block text-xs font-black uppercase tracking-[0.16em] text-[var(--homepage-panel-text-muted)]">
            Clubes disponíveis
          </span>
          <Select
            aria-label="Selecionar novo clube"
            disabled={isBusy}
            onValueChange={setChosenClubId}
            options={clubs.map((club) => ({
              description: [club.description, club.id === currentClub?.id ? "Clube atual" : null]
                .filter(Boolean)
                .join(" · "),
              value: club.id,
              label: club.name,
              leadingContent: <ClubCrest {...club} />,
            }))}
            value={selectedClubId}
          />
        </label>

        <Button
          className="h-fit gap-2 rounded-full px-5 py-3 text-sm font-black"
          disabled={!canSwitchClub}
          onClick={() => setIsTransferConfirmationOpen(true)}
          variant="primary"
        >
          <Trophy className="h-4 w-4" strokeWidth={3} />
          {runningActionId === SWITCH_CLUB_ACTION_ID ? "Trocando..." : "Confirmar troca"}
        </Button>
      </div>

      <div className="mt-7 flex gap-3 max-sm:flex-col">
        <InfoBox>
          Depois de confirmar, você passa a defender o novo clube e 1 Passe de Transferência será
          removido do seu inventário. A troca é imediata ou, se o seu clube estiver jogando, vale
          quando a rodada terminar.
        </InfoBox>

        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-center gap-2.5 rounded-[22px] border border-[var(--homepage-vip-border)] bg-[linear-gradient(180deg,var(--homepage-vip-start)_0%,var(--homepage-vip-end)_100%)] p-2 shadow-[0_10px_24px_var(--homepage-vip-shadow)]">
            <p className="text-xs font-black uppercase tracking-[0.16em] text-[var(--homepage-vip-text)]">
              Seus passes
            </p>
            <p className="text-center text-2xl font-black leading-none text-[var(--homepage-vip-text)]">
              {transferPassesCount}
            </p>
          </div>
          <BuyTransferPass
            isBusy={isBusy}
            isBuying={runningActionId === BUY_PASS_ACTION_ID}
            offer={transferPassOffer}
            onBuy={onBuyTransferPass}
            onReload={onReload}
          />
        </div>
      </div>

      <ConfirmationModal
        cancelLabel="Cancelar"
        confirmLabel="Sim"
        message="Tem certeza que deseja trocar de time?"
        onCancel={() => setIsTransferConfirmationOpen(false)}
        onConfirm={handleConfirmTransfer}
        open={isTransferConfirmationOpen}
      >
        {roleLossText ? <InfoBox>{roleLossText}</InfoBox> : null}
      </ConfirmationModal>
    </div>
  );
}

/** With the coins of the player. In real money it is not in the app yet (#153). */
function BuyTransferPass({
  isBusy,
  isBuying,
  offer,
  onBuy,
  onReload,
}: Readonly<{
  isBusy: boolean;
  isBuying: boolean;
  offer: TransferPassOffer;
  onBuy: (item: CoinStoreItem, quantity: number) => void;
  onReload: () => void;
}>) {
  const [isPurchaseOpen, setIsPurchaseOpen] = useState(false);
  const blockText = getTransferPassBlockText(offer);

  return (
    <>
      {offer.status === "unavailable" ? (
        <Button
          className="h-fit rounded-full px-5 py-3 text-sm font-black"
          disabled={isBusy}
          onClick={onReload}
          variant="secondary"
        >
          Tentar novamente
        </Button>
      ) : (
        <Button
          className="h-fit gap-2 rounded-full px-5 py-3 text-sm font-black"
          disabled={blockText !== null || isBusy}
          onClick={() => setIsPurchaseOpen(true)}
          variant="secondary"
        >
          <CircleDollarSign className="h-4 w-4" strokeWidth={3} />
          {isBuying ? "Comprando..." : "Comprar passe"}
        </Button>
      )}
      {blockText ? (
        <p className="text-center text-sm font-bold text-[var(--homepage-panel-text-muted)] sm:max-w-48">{blockText}</p>
      ) : null}

      {isPurchaseOpen && offer.status === "onSale" ? (
        <CoinPurchaseModal
          coins={offer.coins}
          item={offer.item}
          onCancel={() => setIsPurchaseOpen(false)}
          onConfirm={(quantity) => {
            setIsPurchaseOpen(false);
            onBuy(offer.item, quantity);
          }}
        />
      ) : null}
    </>
  );
}
