import { keepLastData } from "./keep-last-data.ts";

export type ListStart<Item> = {
  hasMore: boolean;
  items: Item[];
};

/** Loads the first `count` items of a list. */
export type LoadListStart<Item> = (count: number, signal?: AbortSignal) => Promise<ListStart<Item>>;

export const LIST_PAGE_SIZE = 20;

/**
 * A list that grows on the screen. It is always loaded from the first item, because items can be added, removed or
 * changed while it is open. When a later load fails, the screen keeps what it had.
 */
export function createGrowingList<Item>(loadListStart: LoadListStart<Item>) {
  let wantedCount = LIST_PAGE_SIZE;

  return {
    load: keepLastData((signal) => loadListStart(wantedCount, signal)),
    /** The next `load` has one more page. */
    wantMore(): void {
      wantedCount += LIST_PAGE_SIZE;
    },
  };
}
