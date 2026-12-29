import type { ReactNode } from "react";

import { InfoBox } from "@/components/ui/InfoBox";
import { ServerDataContent } from "@/components/ui/ServerDataContent";
import type { ServerList } from "@/lib/server-list";

/** Shows the items, or why there are none on the screen. */
export function ServerListContent<Item>({
  children,
  emptyMessage,
  list,
  onReload,
}: Readonly<{
  children: (items: Item[]) => ReactNode;
  emptyMessage: string;
  list: ServerList<Item>;
  onReload: () => void;
}>) {
  return (
    <ServerDataContent
      content={list.status === "ready" ? { data: list.items, status: "ready" } : list}
      onReload={onReload}
    >
      {(items) => (items.length > 0 ? children(items) : <InfoBox>{emptyMessage}</InfoBox>)}
    </ServerDataContent>
  );
}
