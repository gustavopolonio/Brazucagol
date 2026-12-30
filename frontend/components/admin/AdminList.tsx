import type { ReactNode } from "react";

import type { AdminListState } from "@/components/admin/useAdminList";
import { Button } from "@/components/ui/Button";
import { ServerFailure } from "@/components/ui/ServerDataContent";
import { ServerListContent } from "@/components/ui/ServerListContent";

/** A list with its own scroll, so that it can grow without moving the rest of the panel away. */
export function AdminList<Item>({
  children,
  emptyMessage,
  isDisabled,
  listState: { hasMore, isLoadingMore, isOutdated, list, refresh, reload, showMore },
  moreLabel,
  outdatedMessage,
}: Readonly<{
  /** One `li` for each item. */
  children: (item: Item) => ReactNode;
  emptyMessage: string;
  isDisabled: boolean;
  listState: AdminListState<Item>;
  moreLabel: string;
  outdatedMessage: string;
}>) {
  return (
    <div className="max-h-[32rem] space-y-3 overflow-y-auto">
      <ServerListContent emptyMessage={emptyMessage} list={list} onReload={reload}>
        {(items) => <ul className="space-y-2">{items.map(children)}</ul>}
      </ServerListContent>

      {isOutdated ? (
        <ServerFailure message={outdatedMessage} onReload={() => void refresh()} />
      ) : hasMore ? (
        <div className="flex justify-center pb-1">
          <Button
            className="rounded-full px-5 py-2.5 text-sm font-black"
            disabled={isDisabled || isLoadingMore}
            onClick={showMore}
            variant="secondary"
          >
            {isLoadingMore ? "Carregando..." : moreLabel}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
