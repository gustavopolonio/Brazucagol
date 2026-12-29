import { ClubLink } from "@/components/clubs/ClubLink";
import { ClubBadge } from "@/components/layout/ClubBadge";
import { ClubCrest } from "@/components/rounds/ClubCrest";
import { cn } from "@/lib/cn";

import type { RoundClub } from "@/components/rounds/rounds-data";

export function ClubPanel({
  align,
  club,
}: Readonly<{
  align: "left" | "right";
  club: RoundClub;
}>) {
  return (
    <div
      className={cn(
        "flex h-full min-w-0 flex-col justify-between gap-4",
        align === "right" ? "items-end text-right" : "items-start text-left"
      )}
    >
      <ClubLink
        className="flex max-w-full flex-col items-center gap-3 rounded-[20px] border border-white/10 bg-[linear-gradient(180deg,rgba(255,255,255,0.08)_0%,rgba(255,255,255,0.03)_100%)] p-4 max-md:w-full max-md:p-2 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
        clubId={club.id}
      >
        {club.shortName ? (
          <ClubBadge imageUrl={club.imageUrl} shortName={club.shortName} />
        ) : (
          <ClubCrest className="h-23 w-23 text-white/70 max-md:h-16 max-md:w-16" clubName={club.name} imageUrl={club.imageUrl} />
        )}
        <span className="max-w-full truncate text-sm max-md:text-xs max-md:tracking-normal font-black uppercase tracking-[0.08em] text-white [text-shadow:0_1px_2px_var(--homepage-nameplate-text-shadow)]" title={club.name}>
          {club.name}
        </span>
      </ClubLink>
    </div>
  );
}
