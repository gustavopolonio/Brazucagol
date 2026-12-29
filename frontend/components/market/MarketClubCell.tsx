import { ArrowDown, ArrowUp } from "lucide-react";

import { ClubLink } from "@/components/clubs/ClubLink";
import { ClubBadge } from "@/components/layout/ClubBadge";
import { getMockClubId } from "@/components/rounds/rounds-data";

type MarketClubCellProps = {
  clubImageUrl?: string;
  clubName: string;
  clubShortName: string;
  showArrivalIndicator?: boolean;
  showDepartureIndicator?: boolean;
};

/** Only for the mock data, whose clubs have a short name. */
export function MarketClubCell({
  clubImageUrl,
  clubName,
  clubShortName,
  showArrivalIndicator = false,
  showDepartureIndicator = false,
}: Readonly<MarketClubCellProps>) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      {showDepartureIndicator ? (
        <ArrowDown className="h-5 w-5 text-[var(--destructive)]" />
      ) : null}

      {showArrivalIndicator ? (
        <ArrowUp className="h-5 w-5 text-[var(--homepage-highlight-label)]" />
      ) : null}

      <ClubLink className="flex min-w-0 items-center gap-3" clubId={getMockClubId(clubShortName)}>
        <span className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-[16px] border border-[var(--homepage-panel-divider)] bg-white shadow-[0_10px_22px_rgba(73,54,20,0.08)]">
          <ClubBadge imageUrl={clubImageUrl} shortName={clubShortName} />
        </span>

        <span className="truncate text-base font-black text-[var(--homepage-panel-text-strong)]">
          {clubName}
        </span>
      </ClubLink>
    </div>
  );
}
