"use client";

import { ClubSection } from "@/components/clubs/ClubSection";
import type { LoadSeasonCompetitions } from "@/components/clubs/season-competitions";
import { useClubCupSquad } from "@/components/clubs/useClub";
import { SQUAD_CUP_NAME } from "@/components/rounds/rounds-view";
import { InfoBox } from "@/components/ui/InfoBox";
import { ServerListContent } from "@/components/ui/ServerListContent";

/** The players that the club chose for the cup of the current season. Only for its members. */
export function ClubCupSquadTab({
  clubId,
  loadSeasonCompetitions,
}: Readonly<{ clubId: string; loadSeasonCompetitions: LoadSeasonCompetitions }>) {
  const { list, reload } = useClubCupSquad(clubId, loadSeasonCompetitions);

  return (
    <ServerListContent
      emptyMessage={`A temporada atual ainda não tem ${SQUAD_CUP_NAME}.`}
      list={list}
      onReload={reload}
    >
      {([{ maxPlayers, players }]) => (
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
            <InfoBox>O clube ainda não escalou ninguém para a {SQUAD_CUP_NAME}.</InfoBox>
          )}
        </ClubSection>
      )}
    </ServerListContent>
  );
}
