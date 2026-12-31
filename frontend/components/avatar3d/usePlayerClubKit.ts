import { useMemo } from "react";

import { usePlayerProfileStore } from "@/stores/playerProfileStore";

import type { Avatar3dKit } from "./avatar3dConfig";
import { toAvatar3dKit } from "./avatar3dKit";

/** The kit of the club of the logged in player. The default one until the profile is loaded, and with mock data. */
export function usePlayerClubKit(): Avatar3dKit {
  const club = usePlayerProfileStore((state) => state.profile?.club ?? null);

  return useMemo(() => toAvatar3dKit(club), [club]);
}
