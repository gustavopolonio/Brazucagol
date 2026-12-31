import { cn } from "@/lib/cn";
import type { PlayerItem } from "@/lib/inventory-api";
import { getLotExpiryText, type ItemLot } from "@/lib/item-lots";

/** When each lot of an item expires. */
export function ItemLots({
  currentDate,
  isExpired,
  lots,
}: Readonly<{
  currentDate: Date;
  isExpired?: boolean;
  lots: ItemLot[];
}>) {
  return (
    <ul className="space-y-1 text-sm font-bold text-[var(--homepage-panel-text-muted)]">
      {lots.map((lot, lotIndex) => (
        <li className={lots.length > 1 ? undefined : "first-letter:uppercase"} key={lotIndex}>
          {lots.length > 1 ? `x${lot.quantity.toLocaleString("pt-BR")} ` : ""}
          {getLotExpiryText(lot, { currentDate, isExpired })}
        </li>
      ))}
    </ul>
  );
}

/** Items that are only shown, without an action. */
export function ItemLotsGrid({
  currentDate,
  isExpired = false,
  items,
}: Readonly<{
  currentDate: Date;
  isExpired?: boolean;
  items: Pick<PlayerItem, "id" | "lots" | "name" | "quantity">[];
}>) {
  return (
    <ul className="grid gap-2 sm:grid-cols-2">
      {items.map(({ id, lots, name, quantity }) => (
        <li
          className={cn(
            "rounded-[14px] border border-[var(--homepage-panel-divider)] px-3 py-2",
            isExpired ? "border-dashed bg-[var(--homepage-panel-surface-subtle)]" : "bg-white",
          )}
          key={id}
        >
          <p className="flex items-center justify-between gap-3 font-black text-[var(--homepage-panel-text-strong)]">
            <span className="min-w-0 wrap-anywhere">{name}</span>
            <span className="shrink-0">x{quantity.toLocaleString("pt-BR")}</span>
          </p>
          <ItemLots currentDate={currentDate} isExpired={isExpired} lots={lots} />
        </li>
      ))}
    </ul>
  );
}
