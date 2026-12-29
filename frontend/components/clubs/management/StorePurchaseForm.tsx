"use client";

import { useState } from "react";

import { canManageItem, parseQuantity } from "@/components/clubs/management/management-view";
import { ManagementField } from "@/components/clubs/management/ManagementField";
import { useStoreItems, type ManagementAction } from "@/components/clubs/management/useClubManagement";
import { useConfirmation } from "@/components/clubs/management/useConfirmation";
import { Button } from "@/components/ui/Button";
import { InfoBox } from "@/components/ui/InfoBox";
import { Select } from "@/components/ui/Select";
import { ServerListContent } from "@/components/ui/ServerListContent";
import { clubManagementApi, type StoreItem } from "@/lib/club-management-api";

/** Only what the store sells for coins: the API has no purchase for real money for a club. */
export function StorePurchaseForm({
  clubCoins,
  clubId,
  managementAction,
  viewerRole,
}: Readonly<{
  clubCoins: number;
  clubId: string;
  managementAction: ManagementAction;
  viewerRole: string;
}>) {
  const { list, reload } = useStoreItems();
  const emptyMessage = "A loja não tem nada que você possa comprar com as moedas do clube.";

  return (
    <ServerListContent emptyMessage={emptyMessage} list={list} onReload={reload}>
      {(storeItems) => {
        const buyableItems = storeItems.flatMap(({ coinPrice, ...storeItem }) =>
          coinPrice !== null && canManageItem(viewerRole, storeItem.type) ? [{ ...storeItem, coinPrice }] : [],
        );

        return buyableItems.length > 0 ? (
          <PurchaseFields
            clubCoins={clubCoins}
            clubId={clubId}
            managementAction={managementAction}
            storeItems={buyableItems}
          />
        ) : (
          <InfoBox>{emptyMessage}</InfoBox>
        );
      }}
    </ServerListContent>
  );
}

function PurchaseFields({
  clubCoins,
  clubId,
  managementAction: { isBusy, runAction, runningActionId },
  storeItems,
}: Readonly<{
  clubCoins: number;
  clubId: string;
  managementAction: ManagementAction;
  storeItems: (StoreItem & { coinPrice: number })[];
}>) {
  const { askConfirmation, confirmationModal } = useConfirmation();
  const [storeItemId, setStoreItemId] = useState("");
  const [quantityText, setQuantityText] = useState("1");
  const storeItem = storeItems.find(({ id }) => id === storeItemId);
  const quantity = parseQuantity(quantityText, Number.MAX_SAFE_INTEGER);
  const totalPrice = storeItem && quantity !== null ? storeItem.coinPrice * quantity : null;
  const isAffordable = totalPrice !== null && totalPrice <= clubCoins;

  function handleBuy() {
    if (!storeItem || quantity === null || totalPrice === null) {
      return;
    }

    const purchaseText = `${storeItem.name} x${quantity.toLocaleString("pt-BR")}`;

    askConfirmation({
      confirmLabel: "Comprar",
      consequence: "O item vai para o clube. Depois, ele pode ser dado a um jogador.",
      message: `Tem certeza que deseja comprar ${purchaseText} por ${totalPrice.toLocaleString("pt-BR")} moedas do clube?`,
      onConfirm: () =>
        runAction({
          action: "buyItem",
          onSuccess: () => {
            setStoreItemId("");
            setQuantityText("1");
          },
          send: () => clubManagementApi.buyItem(clubId, storeItem.id, quantity),
          successText: `O clube comprou ${purchaseText}.`,
        }),
    });
  }

  return (
    <div className="space-y-3">
      <p className="text-sm font-black text-[var(--homepage-panel-text-strong)]">
        O clube tem {clubCoins.toLocaleString("pt-BR")} moedas.
      </p>
      <Select
        aria-label="Item da loja"
        disabled={isBusy}
        onValueChange={setStoreItemId}
        options={storeItems.map(({ coinPrice, id, name }) => ({
          description: `${coinPrice.toLocaleString("pt-BR")} moedas cada`,
          label: name,
          value: id,
        }))}
        placeholder="Escolha o item"
        value={storeItemId}
      />
      <ManagementField
        disabled={isBusy}
        inputMode="numeric"
        label="Quantidade"
        onChange={(event) => setQuantityText(event.target.value)}
        value={quantityText}
      />
      {totalPrice !== null ? (
        <p className="text-sm font-semibold text-[var(--homepage-panel-text)]">
          Total: {totalPrice.toLocaleString("pt-BR")} moedas.
          {isAffordable ? null : " O clube não tem moedas suficientes."}
        </p>
      ) : null}
      <Button
        className="rounded-full px-5 py-3 text-sm font-black"
        disabled={isBusy || !isAffordable}
        onClick={handleBuy}
        variant="primary"
      >
        {runningActionId === "buyItem" ? "Enviando..." : "Comprar"}
      </Button>
      {confirmationModal}
    </div>
  );
}
