import { Coins, CreditCard } from "lucide-react";

import { StoreItemFrame } from "@/components/store/StoreItemFrame";
import { realMoneyFormatter } from "@/components/store/store-utils";
import { formatCoinsText, getMissingCoinsText } from "@/components/store/store-view";
import { Button } from "@/components/ui/Button";
import {
  isSoldForCoins,
  isSoldForRealMoney,
  type CoinStoreItem,
  type RealMoneyStoreItem,
  type StoreCatalogItem,
} from "@/lib/store-api";

/** One item of the API, with each way to pay for it. */
export function ServerStoreItemCard({
  buyingItemId,
  coins,
  onBuy,
  onBuyWithRealMoney,
  storeItem,
}: Readonly<{
  buyingItemId: string | null;
  coins: number;
  onBuy: (storeItem: CoinStoreItem) => void;
  onBuyWithRealMoney: (storeItem: RealMoneyStoreItem) => void;
  storeItem: StoreCatalogItem;
}>) {
  return (
    <StoreItemFrame storeItem={storeItem}>
      <div className="space-y-3">
        {isSoldForCoins(storeItem) ? (
          <CoinPrice buyingItemId={buyingItemId} coins={coins} onBuy={onBuy} storeItem={storeItem} />
        ) : null}

        {isSoldForRealMoney(storeItem) ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2 font-black text-[var(--homepage-highlight-label)]">
              <CreditCard className="h-4 w-4" />
              {realMoneyFormatter.format(storeItem.realMoneyPriceCents / 100)}
            </span>
            <Button
              aria-label={`Comprar ${storeItem.name} em reais`}
              className="rounded-full px-5 py-2 text-sm font-black"
              disabled={buyingItemId !== null}
              onClick={() => onBuyWithRealMoney(storeItem)}
              variant="primary"
            >
              Comprar
            </Button>
          </div>
        ) : null}
      </div>
    </StoreItemFrame>
  );
}

function CoinPrice({
  buyingItemId,
  coins,
  onBuy,
  storeItem,
}: Readonly<{
  buyingItemId: string | null;
  coins: number;
  onBuy: (storeItem: CoinStoreItem) => void;
  storeItem: CoinStoreItem;
}>) {
  const missingCoinsText = getMissingCoinsText(storeItem, coins);

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-2 font-black text-[var(--homepage-stat-highlight)]">
          <Coins className="h-4 w-4" />
          {formatCoinsText(storeItem.coinPrice)}
        </span>
        <Button
          aria-label={`Comprar ${storeItem.name} com moedas`}
          className="rounded-full px-5 py-2 text-sm font-black"
          disabled={missingCoinsText !== null || buyingItemId !== null}
          onClick={() => onBuy(storeItem)}
          variant="primary"
        >
          {buyingItemId === storeItem.id ? "Comprando..." : "Comprar"}
        </Button>
      </div>
      {missingCoinsText ? (
        <p className="mt-2 text-sm font-bold text-[var(--homepage-panel-text-muted)]">{missingCoinsText}</p>
      ) : null}
    </div>
  );
}
