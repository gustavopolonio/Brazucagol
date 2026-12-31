import type { ClubKit } from "../../lib/club-kit.ts";
import { getImageUrl } from "../../lib/image-url.ts";
import { DEFAULT_CLUB_KIT, type Avatar3dKit } from "./avatar3dConfig.ts";

/** What the avatar of a player of this club wears. */
export function toAvatar3dKit(club: { kit: ClubKit | null; logoUrl: string | null } | null): Avatar3dKit {
  return club?.kit ? { ...club.kit, crestUrl: getImageUrl(club.logoUrl) ?? null } : DEFAULT_CLUB_KIT;
}
