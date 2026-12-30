import assert from "node:assert/strict";
import { test } from "node:test";

import { createGrowingList, LIST_PAGE_SIZE } from "./growing-list.ts";

const { signal } = new AbortController();

test("loads one more page only after it is asked, always from the first item", async () => {
  const requestedCounts: number[] = [];
  const growingList = createGrowingList(async (count) => {
    requestedCounts.push(count);
    return { hasMore: true, items: ["first"] };
  });

  await growingList.load(signal);
  await growingList.load(signal);
  growingList.wantMore();

  assert.deepEqual(await growingList.load(signal), { data: { hasMore: true, items: ["first"] }, isOutdated: false });
  assert.deepEqual(requestedCounts, [LIST_PAGE_SIZE, LIST_PAGE_SIZE, 2 * LIST_PAGE_SIZE]);
});

test("a later failure keeps the items, and trying again still has the page that was asked", async () => {
  const requestedCounts: number[] = [];
  let isFailing = false;
  const growingList = createGrowingList(async (count) => {
    requestedCounts.push(count);

    if (isFailing) {
      throw new Error("No answer");
    }

    return { hasMore: false, items: [count] };
  });

  await growingList.load(signal);
  isFailing = true;
  growingList.wantMore();
  assert.deepEqual(await growingList.load(signal), {
    data: { hasMore: false, items: [LIST_PAGE_SIZE] },
    isOutdated: true,
  });

  isFailing = false;
  assert.equal((await growingList.load(signal)).isOutdated, false);
  assert.deepEqual(requestedCounts, [LIST_PAGE_SIZE, 2 * LIST_PAGE_SIZE, 2 * LIST_PAGE_SIZE]);
});
