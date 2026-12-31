import { Crown, Package, Shirt, Ticket, type LucideIcon } from "lucide-react";

import type { StoreItemGroup } from "@/components/store/store-view";

export const storeGroupIcons: Record<StoreItemGroup, LucideIcon> = {
  avatar_item: Shirt,
  other: Package,
  transfer_pass: Ticket,
  vip: Crown,
};
