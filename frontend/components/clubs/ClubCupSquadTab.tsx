"use client";

import { ClubSection } from "@/components/clubs/ClubSection";
import type { LoadSeasonCompetitions } from "@/components/clubs/season-competitions";
import { SquadCupContent } from "@/components/clubs/SquadCupContent";
import { useClubCupSquad } from "@/components/clubs/useClub";
import { InfoBox } from "@/components/ui/InfoBox";
import { ServerDataContent } from "@/components/ui/ServerDataContent";
import type { Cup } from "@/lib/competitions-api";

/** The players that the club chose for a cup of the current season. Only for its members. */
export function ClubCupSquadTab({
  clubId,
  loadSeasonCompetitions,
}: Readonly<{ clubId: string; loadSeasonCompetitions: LoadSeasonCompetitions }>) {
  return (
    <SquadCupContent loadSeasonCompetitions={loadSeasonCompetitions}>
      {(cup) => <CupSquad clubId={clubId} cup={cup} />}
    </SquadCupContent>
  );
}

function CupSquad({ clubId, cup }: Readonly<{ clubId: string; cup: Cup }>) {
  const { content, reload } = useClubCupSquad(clubId, cup.id);

  return (
    <ServerDataContent content={content} onReload={reload}>
      {({ maxPlayers, players }) => (
        <ClubSection title={`Escalação (${players.length} de ${maxPlayers})`}>
          {players.length > 0 ? (
            <ul className="grid gap-2 sm:grid-cols-2">
              {players.map(({ id, name }) => (
                <li
                  className="rounded-[14px] border border-[var(--homepage-panel-divider)] bg-white px-3 py-2 font-black wrap-anywhere text-[var(--homepage-panel-text-strong)]"
                  key={id}
                >
                  {name}
                </li>
              ))}
            </ul>
          ) : (
            <InfoBox>O clube ainda não escalou ninguém para a {cup.name}.</InfoBox>
          )}
        </ClubSection>
      )}
    </ServerDataContent>
  );
}
