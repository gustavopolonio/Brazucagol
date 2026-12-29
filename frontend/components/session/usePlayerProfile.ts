"use client";

import { useEffect } from "react";

import { getPlayerProfileClient } from "@/lib/player-profile";
import type { PlayerProfile } from "@/lib/player-profile-api";
import type { ServerList } from "@/lib/server-list";
import { usePlayerProfileStore } from "@/stores/playerProfileStore";

/**
 * The logged in player as a list of one item, for `ServerListContent`. For the screens that show the player: it
 * loads the profile again when the screen opens, because the club or the role may have changed.
 */
export function usePlayerProfile<Item>(
  toItem: (profile: PlayerProfile) => Item,
): { list: ServerList<Item>; reload: () => void } {
  const { failure, profile } = usePlayerProfileStore();

  useEffect(() => {
    getPlayerProfileClient()?.refresh();
  }, []);

  return {
    list: getProfileList(),
    reload: () => getPlayerProfileClient()?.reload(),
  };

  function getProfileList(): ServerList<Item> {
    if (profile) {
      return { items: [toItem(profile)], status: "ready" };
    }

    return failure ? { failure, status: "failed" } : { status: "loading" };
  }
}
