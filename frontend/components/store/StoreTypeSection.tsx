import type { ReactNode } from "react";

import { storeGroupIcons } from "@/components/store/store-icons";
import type { StoreItemGroup } from "@/components/store/store-view";

const storeGroupTitles: Record<StoreItemGroup, string> = {
  avatar_item: "Itens de avatar",
  other: "Outros itens",
  transfer_pass: "Passe de transferência",
  vip: "VIPs",
};

export function StoreTypeSection({
  children,
  description,
  storeItemGroup,
}: Readonly<{
  /** The cards of the items. */
  children: ReactNode;
  description: string;
  storeItemGroup: StoreItemGroup;
}>) {
  const StoreGroupIcon = storeGroupIcons[storeItemGroup];

  return (
    <section className="rounded-[22px] border border-[var(--homepage-panel-divider)] bg-white/82 p-4 shadow-[0_10px_24px_rgba(73,54,20,0.08)]">
      <div className="mb-4 flex items-center gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] border border-[var(--homepage-vip-border)] bg-[linear-gradient(180deg,var(--homepage-vip-start)_0%,var(--homepage-vip-end)_100%)] text-[var(--homepage-vip-text)] shadow-[0_6px_14px_var(--homepage-vip-shadow)]">
          <StoreGroupIcon className="h-5 w-5" strokeWidth={2.5} />
        </span>
        <div>
          <h2 className="text-lg font-black text-[var(--homepage-panel-text-strong)]">
            {storeGroupTitles[storeItemGroup]}
          </h2>
          <p className="text-sm font-semibold text-[var(--homepage-panel-text-muted)]">
            {description}
          </p>
        </div>
      </div>

      <div className="grid gap-3 lg:grid-cols-2">{children}</div>
    </section>
  );
}
