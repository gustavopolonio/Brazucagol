import type { ReactNode } from "react";

import { storeGroupIcons } from "@/components/store/store-icons";
import { getStoreItemDescription } from "@/components/store/store-utils";
import { getStoreItemGroup } from "@/components/store/store-view";

/** What the item is. The children are how it is bought. */
export function StoreItemFrame({
  children,
  storeItem,
}: Readonly<{
  children: ReactNode;
  storeItem: { durationSeconds?: number | null; name: string; type: string };
}>) {
  const StoreItemIcon = storeGroupIcons[getStoreItemGroup(storeItem.type)];
  const description = getStoreItemDescription(storeItem);

  return (
    <article className="flex flex-col gap-3.5 justify-between rounded-[20px] border border-[var(--homepage-highlight-border)] bg-[linear-gradient(180deg,var(--homepage-highlight-start)_0%,var(--homepage-highlight-end)_100%)] p-4 shadow-[0_12px_28px_rgba(73,54,20,0.1)]">
      <div className="space-y-1">
        <div className="min-w-0 flex items-center gap-3">
          <StoreItemIcon
            className="mt-0.5 h-4 w-4 shrink-0 text-[var(--homepage-vip-text)]"
            strokeWidth={2.5}
          />
          <h3 className="min-w-0 text-lg font-black wrap-anywhere text-[var(--homepage-panel-text-strong)]">
            {storeItem.name}
          </h3>
        </div>
        {description ? (
          <p className="text-sm font-semibold text-[var(--homepage-panel-text-muted)]">{description}</p>
        ) : null}
      </div>

      {children}
    </article>
  );
}
