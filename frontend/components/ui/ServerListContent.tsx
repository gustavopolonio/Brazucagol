import type { ReactNode } from "react";

import { Button } from "@/components/ui/Button";
import { InfoBox } from "@/components/ui/InfoBox";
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
  switch (list.status) {
  case "loading":
    return (
      <p className="p-4 text-center font-bold text-[var(--homepage-panel-text)]" role="status">
        Carregando...
      </p>
    );

  case "failed":
    return (
      <div className="flex flex-col items-center gap-4">
        <div className="w-full" role="alert">
          <InfoBox>{list.failure.message}</InfoBox>
        </div>
        <Button className="rounded-full px-6 py-3 text-sm font-black" onClick={onReload} variant="primary">
          Tentar novamente
        </Button>
      </div>
    );

  case "ready":
    return list.items.length > 0 ? children(list.items) : <InfoBox>{emptyMessage}</InfoBox>;
  }
}
