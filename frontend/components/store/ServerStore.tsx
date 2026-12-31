"use client";

import { useState } from "react";
import { Coins } from "lucide-react";

import { CoinPurchaseModal } from "@/components/store/CoinPurchaseModal";
import { PaymentOrderNotice } from "@/components/store/PaymentOrderNotice";
import { PurchaseHistory } from "@/components/store/PurchaseHistory";
import { RealMoneyPurchaseModal } from "@/components/store/RealMoneyPurchaseModal";
import { ServerStoreItemCard } from "@/components/store/ServerStoreItemCard";
import { StoreTypeSection } from "@/components/store/StoreTypeSection";
import { formatGameCoins } from "@/components/store/store-utils";
import { groupStoreItems, type StoreItemGroup } from "@/components/store/store-view";
import { useServerStore, type StoreData } from "@/components/store/useServerStore";
import { ActionFeedbackBox } from "@/components/ui/ActionFeedbackBox";
import { InfoBox } from "@/components/ui/InfoBox";
import { ServerDataContent, ServerFailure } from "@/components/ui/ServerDataContent";
import { Tabs } from "@/components/ui/Tabs";
import type { CoinStoreItem, RealMoneyStoreItem } from "@/lib/store-api";

const storeGroupTexts: Record<StoreItemGroup, { description: string; tabLabel: string }> = {
  avatar_item: { description: "Itens para o visual do seu jogador.", tabLabel: "Avatar" },
  other: { description: "Mais itens do jogo.", tabLabel: "Outros" },
  transfer_pass: { description: "Use para trocar de time.", tabLabel: "Transferência" },
  vip: { description: "Reduz pela metade o tempo dos chutes.", tabLabel: "VIPs" },
};

/** The store with the items, the coins and the purchases of the API. */
export function ServerStore() {
  const { buyingItemId, buyItem, buyItemWithRealMoney, content, feedback, paymentOrder, refresh, reload } =
    useServerStore();
  const { state: paymentOrderState, ...paymentOrderActions } = paymentOrder;

  return (
    <div className="space-y-5 px-3 py-3 md:px-5 md:py-5">
      {feedback ? <ActionFeedbackBox feedback={feedback} /> : null}
      {paymentOrderState ? (
        <PaymentOrderNotice {...paymentOrderActions} isDisabled={buyingItemId !== null} state={paymentOrderState} />
      ) : null}

      <ServerDataContent content={content} onReload={reload}>
        {({ data, isOutdated }) => (
          <>
            {isOutdated ? <ServerFailure message="Não foi possível atualizar a loja." onReload={refresh} /> : null}
            <StoreContent
              {...data}
              buyingItemId={buyingItemId}
              onBuy={buyItem}
              onBuyWithRealMoney={buyItemWithRealMoney}
              onReload={reload}
            />
          </>
        )}
      </ServerDataContent>
    </div>
  );
}

function StoreContent({
  buyingItemId,
  coins,
  items,
  onBuy,
  onBuyWithRealMoney,
  onReload,
  purchases,
}: Readonly<
  StoreData & {
    buyingItemId: string | null;
    onBuy: (item: CoinStoreItem, quantity: number) => void;
    onBuyWithRealMoney: (item: RealMoneyStoreItem, quantity: number) => void;
    onReload: () => void;
  }
>) {
  const [itemToBuy, setItemToBuy] = useState<CoinStoreItem | null>(null);
  const [itemToPay, setItemToPay] = useState<RealMoneyStoreItem | null>(null);
  const storeGroups = groupStoreItems(items);

  function handleConfirm(quantity: number) {
    setItemToBuy(null);

    if (itemToBuy) {
      onBuy(itemToBuy, quantity);
    }
  }

  function handleRealMoneyConfirm(quantity: number) {
    setItemToPay(null);

    if (itemToPay) {
      onBuyWithRealMoney(itemToPay, quantity);
    }
  }

  return (
    <div className="grid gap-5 2xl:grid-cols-[1fr_270px]">
      {storeGroups.length > 0 ? (
        <Tabs
          defaultValue={storeGroups[0].group}
          tabs={storeGroups.map(({ group, items: groupItems }) => ({
            content: (
              <StoreTypeSection description={storeGroupTexts[group].description} storeItemGroup={group}>
                {groupItems.map((storeItem) => (
                  <ServerStoreItemCard
                    buyingItemId={buyingItemId}
                    coins={coins}
                    key={storeItem.id}
                    onBuy={setItemToBuy}
                    onBuyWithRealMoney={setItemToPay}
                    storeItem={storeItem}
                  />
                ))}
              </StoreTypeSection>
            ),
            label: storeGroupTexts[group].tabLabel,
            value: group,
          }))}
        />
      ) : (
        <div>
          <InfoBox>A loja não tem nenhum item à venda agora.</InfoBox>
        </div>
      )}

      <div className="space-y-3">
        <div className="rounded-[18px] border border-[var(--homepage-highlight-border)] bg-[linear-gradient(180deg,var(--homepage-highlight-start)_0%,var(--homepage-highlight-end)_100%)] px-4 py-3 text-[var(--homepage-stat-highlight)] shadow-[0_6px_14px_rgba(73,54,20,0.08)]">
          <p className="flex items-center gap-2 text-xs font-black uppercase tracking-[0.14em]">
            <Coins className="h-4 w-4" />
            Suas moedas
          </p>
          <p className="mt-1 text-2xl font-black leading-none">{formatGameCoins(coins)}</p>
        </div>
        <InfoBox>
          O que você compra com moedas vai para o seu inventário na hora. As compras em reais chegam assim que o
          pagamento é confirmado.
        </InfoBox>
        <PurchaseHistory onReload={onReload} purchases={purchases} />
      </div>

      {itemToBuy ? (
        <CoinPurchaseModal
          coins={coins}
          item={itemToBuy}
          onCancel={() => setItemToBuy(null)}
          onConfirm={handleConfirm}
        />
      ) : null}

      {itemToPay ? (
        <RealMoneyPurchaseModal
          item={itemToPay}
          onCancel={() => setItemToPay(null)}
          onConfirm={handleRealMoneyConfirm}
        />
      ) : null}
    </div>
  );
}
