"use client";

import { useMemo, useState } from "react";

import { InfoBox } from "@/components/ui/InfoBox";
import { Tabs, type TabItem } from "@/components/ui/Tabs";
import { StoreCart } from "@/components/store/StoreCart";
import { StoreItemCard } from "@/components/store/StoreItemCard";
import { StoreTypeSection } from "@/components/store/StoreTypeSection";
import {
  simulatedCheckoutUrl,
  storeItems,
  type StoreItemType,
} from "@/components/store/store-data";
import {
  getCartItems,
  getCartTotalCents,
  getCartTotalCoins,
  getTotalCartQuantity,
  groupStoreItemsByType,
  type CartQuantities,
} from "@/components/store/store-utils";

const storeTypeOrder: StoreItemType[] = ["vip", "transfer_pass"];

const storeTypeDescriptions: Record<StoreItemType, string> = {
  vip: "Disponível para compra com dinheiro real (pix ou cartão de crédito).",
  transfer_pass: "Disponível para compra com dinheiro real ou moedas do jogo. Selecione abaixo o modo de compra que preferir.",
};

/** Only the mock data has a cart: the purchase with real money, which needs it, is not in the app yet (#153). */
export function MockStore() {
  const [cartQuantities, setCartQuantities] = useState<CartQuantities>({});

  const itemsByType = useMemo(() => groupStoreItemsByType(storeItems), []);
  const cartItems = getCartItems(storeItems, cartQuantities);
  const cartTotalCents = getCartTotalCents(cartItems);
  const cartTotalCoins = getCartTotalCoins(cartItems);
  const totalCartQuantity = getTotalCartQuantity(cartItems);
  const storeTabs: TabItem<StoreItemType>[] = storeTypeOrder.map((storeItemType) => ({
    content: (
      <StoreTypeSection description={storeTypeDescriptions[storeItemType]} storeItemGroup={storeItemType}>
        {itemsByType[storeItemType].map((storeItem) => (
          <StoreItemCard
            cartQuantities={cartQuantities}
            key={storeItem.id}
            onCartQuantityChange={handleCartQuantityChange}
            storeItem={storeItem}
          />
        ))}
      </StoreTypeSection>
    ),
    label: storeItemType === "vip" ? "VIPs" : "Transferência",
    value: storeItemType,
  }));

  function handleCartQuantityChange(storeItemId: string, nextQuantity: number) {
    setCartQuantities((currentCartQuantities) => {
      const safeQuantity = Math.max(nextQuantity, 0);

      if (safeQuantity === 0) {
        const nextCartQuantities = { ...currentCartQuantities };
        delete nextCartQuantities[storeItemId];
        return nextCartQuantities;
      }

      return {
        ...currentCartQuantities,
        [storeItemId]: safeQuantity,
      };
    });
  }

  function handleRealMoneyCheckout() {
    window.location.href = simulatedCheckoutUrl;
  }

  return (
    <div className="grid gap-5 px-3 py-3 md:px-5 md:py-5 2xl:grid-cols-[1fr_270px]">
      <Tabs defaultValue="vip" tabs={storeTabs} />

      <div className="space-y-3">
        <StoreCart
          cartItems={cartItems}
          cartTotalCents={cartTotalCents}
          cartTotalCoins={cartTotalCoins}
          onCheckout={handleRealMoneyCheckout}
          totalCartQuantity={totalCartQuantity}
        />
        <InfoBox>
          Após a compra, os itens podem levar alguns minutos para ficarem disponíveis no seu inventário.
        </InfoBox>
      </div>
    </div>
  );
}
