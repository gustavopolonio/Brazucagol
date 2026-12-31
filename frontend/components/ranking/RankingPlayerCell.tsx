import { Shield } from "lucide-react";

import { ClubLink } from "@/components/clubs/ClubLink";
import { ClubBadge } from "@/components/layout/ClubBadge";
import { LevelIconBadge } from "@/components/layout/LevelIconBadge";
import { PlayerLink } from "@/components/profile/PlayerLink";
import { levelIconByName } from "@/components/ranking/ranking-level-utils";
import type { RankingRow } from "@/components/ranking/ranking-view";
import { RemoteImage } from "@/components/ui/RemoteImage";

export function RankingPlayerCell({
  clubId,
  clubImageUrl,
  clubName,
  clubShortName,
  id,
  levelIconName,
  levelNumber,
  playerName,
}: Readonly<RankingRow>) {
  const clubLabel = clubName ? `Escudo ${clubName}` : "Sem time";

  return (
    <div className="flex min-w-0 items-center">
      <ClubLink
        className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-[16px] border border-[var(--homepage-panel-divider)] bg-white shadow-[0_10px_22px_rgba(73,54,20,0.08)]"
        clubId={clubId}
      >
        {clubShortName ? (
          <ClubBadge imageUrl={clubImageUrl} shortName={clubShortName} />
        ) : (
          <RemoteImage
            alt={clubLabel}
            fallback={<Shield aria-label={clubLabel} className="h-5 w-5 text-muted-foreground" role="img" />}
            imageUrl={clubImageUrl}
            key={clubImageUrl}
          />
        )}
      </ClubLink>

      <div className="ml-4 flex min-w-0 items-center gap-1 max-sm:ml-2 max-sm:flex-col max-sm:items-start">
        {levelIconName ? (
          <LevelIconBadge
            icon={levelIconByName[levelIconName]}
            iconClassName="h-5 w-5"
            className="shrink-0"
          />
        ) : (
          <span
            className="shrink-0 text-xs font-black text-(--homepage-level-icon)"
            title={`Nível ${levelNumber}`}
          >
            Nv. {levelNumber}
          </span>
        )}

        <p
          className="line-clamp-2 text-base font-black wrap-anywhere text-[var(--homepage-panel-text-strong)] max-sm:text-sm max-sm:leading-tight"
          title={playerName}
        >
          <PlayerLink playerId={id}>{playerName}</PlayerLink>
        </p>
      </div>
    </div>
  );
}
