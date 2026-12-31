"use client";

import { useState } from "react";

import { ClubSection } from "@/components/clubs/ClubSection";
import type { ClubGiftsData } from "@/components/clubs/management/management-loaders";
import { canManageItem, parseQuantity } from "@/components/clubs/management/management-view";
import { ManagementField } from "@/components/clubs/management/ManagementField";
import { StorePurchaseForm } from "@/components/clubs/management/StorePurchaseForm";
import {
  useClubGifts,
  type GetTabAction,
  type ManagementAction,
} from "@/components/clubs/management/useClubManagement";
import { useConfirmation } from "@/components/clubs/management/useConfirmation";
import { ItemLots } from "@/components/inventory/ItemLots";
import { OutdatedItemsNotice } from "@/components/inventory/OutdatedItemsNotice";
import { useItemsRefresh } from "@/components/inventory/useItemsRefresh";
import { CLUB_ROLE_LABELS } from "@/components/switch-club/switch-club-view";
import { Button } from "@/components/ui/Button";
import { InfoBox } from "@/components/ui/InfoBox";
import { Select } from "@/components/ui/Select";
import { ServerDataContent } from "@/components/ui/ServerDataContent";
import { clubManagementApi, GIVE_REASON_MAX_LENGTH } from "@/lib/club-management-api";
import { getLotExpiryText } from "@/lib/item-lots";

/** For who manages the items of the club: gives them to the members, and buys more with the coins of the club. */
export function ClubGiftsTab({
  clubCoins,
  clubId,
  getTabAction,
  refreshClub,
  viewerRole,
}: Readonly<{
  clubCoins: number;
  clubId: string;
  getTabAction: GetTabAction;
  /** Loads the number of VIPs again. */
  refreshClub: () => Promise<void>;
  viewerRole: string;
}>) {
  const { content, isOutdated, refresh, reload } = useClubGifts(clubId);
  const managementAction = getTabAction(refresh);
  const currentDate = useItemsRefresh(content.status === "ready" ? content.data.items : [], () => {
    // After an action the items are loaded anyway, and nothing can interrupt it.
    if (!managementAction.isBusy) {
      void refresh();
      void refreshClub();
    }
  });

  return (
    <div className="space-y-4">
      <ClubSection title="Dar um item a um jogador">
        <OutdatedItemsNotice isOutdated={isOutdated} onRefresh={() => void refresh()} />
        <ServerDataContent content={content} onReload={reload}>
          {(data) => (
            <GiftForm
              clubId={clubId}
              currentDate={currentDate}
              data={data}
              managementAction={managementAction}
              viewerRole={viewerRole}
            />
          )}
        </ServerDataContent>
      </ClubSection>

      <ClubSection title="Comprar para o clube">
        <StorePurchaseForm
          clubCoins={clubCoins}
          clubId={clubId}
          managementAction={managementAction}
          viewerRole={viewerRole}
        />
      </ClubSection>
    </div>
  );
}

function GiftForm({
  clubId,
  currentDate,
  data: { items, members },
  managementAction: { isBusy, runAction, runningActionId },
  viewerRole,
}: Readonly<{
  clubId: string;
  currentDate: Date;
  data: ClubGiftsData;
  managementAction: ManagementAction;
  viewerRole: string;
}>) {
  const { askConfirmation, confirmationModal } = useConfirmation();
  const [itemId, setItemId] = useState("");
  const [targetPlayerId, setTargetPlayerId] = useState("");
  const [quantityText, setQuantityText] = useState("1");
  const [reasonText, setReasonText] = useState("");
  const manageableItems = items.filter(({ type }) => canManageItem(viewerRole, type));
  // Chosen again from the current items, because an action may have changed them.
  const item = manageableItems.find(({ id }) => id === itemId);
  const targetPlayer = members.find(({ id }) => id === targetPlayerId);
  const quantity = item ? parseQuantity(quantityText, item.quantity) : null;
  const reason = reasonText.trim();

  if (manageableItems.length === 0) {
    return (
      <InfoBox>
        {items.length === 0
          ? "O clube não tem itens para dar."
          : "O clube só tem VIPs guardados, e só o presidente e o vice-presidente podem dar VIPs."}
      </InfoBox>
    );
  }

  function handleGive() {
    if (!item || !targetPlayer || quantity === null || !reason) {
      return;
    }

    askConfirmation({
      confirmLabel: "Dar o item",
      consequence: "O item sai do clube e não pode ser pego de volta.",
      message: `Tem certeza que deseja dar ${item.name} x${quantity.toLocaleString("pt-BR")} para ${targetPlayer.name}?`,
      onConfirm: () =>
        runAction({
          action: "giveItem",
          onSuccess: () => {
            setItemId("");
            setTargetPlayerId("");
            setQuantityText("1");
            setReasonText("");
          },
          send: () =>
            clubManagementApi.giveItem(clubId, { itemId: item.id, quantity, reason, targetPlayerId: targetPlayer.id }),
          successText: `${targetPlayer.name} recebeu ${item.name} x${quantity.toLocaleString("pt-BR")}.`,
        }),
    });
  }

  return (
    <div className="space-y-3">
      <Select
        aria-label="Item do clube"
        disabled={isBusy}
        onValueChange={setItemId}
        options={manageableItems.map(({ id, lots, name, quantity: storedQuantity }) => ({
          // The first lot is the one that expires first.
          description: [
            `${storedQuantity.toLocaleString("pt-BR")} no clube`,
            ...lots
              .slice(0, 1)
              .map((lot) => `${lots.length > 1 ? `x${lot.quantity.toLocaleString("pt-BR")} ` : ""}${getLotExpiryText(lot, { currentDate })}`),
          ].join(" · "),
          label: name,
          value: id,
        }))}
        placeholder="Escolha o item"
        value={itemId}
      />
      {item ? (
        <div className="space-y-1 rounded-[14px] border border-[var(--homepage-panel-divider)] bg-white px-3 py-2">
          <ItemLots currentDate={currentDate} lots={item.lots} />
          {item.type === "vip" ? (
            <p className="text-sm font-semibold text-[var(--homepage-panel-text)]">
              Os que vencem primeiro são dados primeiro. O vencimento não muda quando o jogador recebe.
            </p>
          ) : null}
        </div>
      ) : null}
      <Select
        aria-label="Jogador que recebe o item"
        disabled={isBusy}
        onValueChange={setTargetPlayerId}
        options={members.map(({ id, name, role }) => ({
          description: CLUB_ROLE_LABELS[role],
          label: name,
          value: id,
        }))}
        placeholder="Escolha o jogador"
        value={targetPlayerId}
      />
      <ManagementField
        disabled={isBusy}
        inputMode="numeric"
        label={item ? `Quantidade (até ${item.quantity.toLocaleString("pt-BR")})` : "Quantidade"}
        onChange={(event) => setQuantityText(event.target.value)}
        value={quantityText}
      />
      <ManagementField
        disabled={isBusy}
        label="Motivo (os jogadores do clube veem nas movimentações)"
        maxLength={GIVE_REASON_MAX_LENGTH}
        onChange={(event) => setReasonText(event.target.value)}
        value={reasonText}
      />
      <Button
        className="rounded-full px-5 py-3 text-sm font-black"
        disabled={isBusy || !item || !targetPlayer || quantity === null || !reason}
        onClick={handleGive}
        variant="primary"
      >
        {runningActionId === "giveItem" ? "Enviando..." : "Dar o item"}
      </Button>
      {confirmationModal}
    </div>
  );
}
