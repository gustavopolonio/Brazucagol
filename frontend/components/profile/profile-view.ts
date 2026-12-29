import type { PlayerProfileData } from "@/components/profile/profileTypes";
import type { PlayerProfile } from "@/lib/player-profile-api";

import { getImageUrl } from "../../lib/image-url.ts";

/** Without `player`, which is not a role to show. */
const CLUB_ROLE_LABELS = new Map([
  ["captain", "capitão"],
  ["director", "diretor"],
  ["president", "presidente"],
  ["vice_president", "vice-presidente"],
]);

/** What the API does not send (honors, conversion...) is left out, and the screen hides it. */
export function toPlayerProfileData({ club, level, name, seasonGoals, totalGoals }: PlayerProfile): PlayerProfileData {
  return {
    clubId: club?.id,
    clubImageUrl: getImageUrl(club?.logoUrl ?? null),
    clubName: club?.name ?? null,
    clubRoleLabel: CLUB_ROLE_LABELS.get(club?.role ?? ""),
    conversionMetrics: [],
    isCaptain: club?.role === "captain",
    kickSummaryStats: [
      { label: "Gols", value: totalGoals.toLocaleString("pt-BR") },
      { label: "Temporada", value: seasonGoals?.toLocaleString("pt-BR") ?? "–" },
    ],
    level: { iconImageUrl: getImageUrl(level.iconUrl), name: level.name, number: level.id },
    playerName: name,
  };
}
