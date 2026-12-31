"use client";

import { useEffect } from "react";

import { loadSeasonRecordCards } from "@/components/awards/SeasonRecords";
import type { SeasonRecordCard } from "@/components/awards/season-records-view";
import { useRefreshedItems, type RefreshedItems } from "@/components/inventory/useItemsRefresh";
import { startItemsRefresh } from "@/lib/items-refresh";

/** The records of the current season. Loaded again once a minute, because no event of the socket has them. */
export function useSeasonRecords(): RefreshedItems<SeasonRecordCard[]> {
  const seasonRecords = useRefreshedItems(loadSeasonRecordCards, "Não foi possível carregar os recordes.");
  const { refresh } = seasonRecords;

  useEffect(() => startItemsRefresh(() => void refresh()), [refresh]);

  return seasonRecords;
}
