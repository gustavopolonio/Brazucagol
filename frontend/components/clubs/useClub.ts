"use client";

import { useCallback, useMemo, useState } from "react";

import {
  getMockClub,
  getMockClubSeason,
  mockClubCupSquad,
  mockClubItems,
  mockClubMembers,
} from "@/components/clubs/clubs-data";
import {
  findClubStanding,
  toClubMemberRows,
  toClubResults,
  toClubSummary,
  type ClubMemberRow,
  type ClubSeason,
  type ClubSummary,
} from "@/components/clubs/club-view";
import type { LoadSeasonCompetitions } from "@/components/clubs/season-competitions";
import { SQUAD_CUP_NAME, toRoundSchedules } from "@/components/rounds/rounds-view";
import { usePlayerProfile } from "@/components/session/usePlayerProfile";
import { useServerData } from "@/components/session/useServerData";
import { useServerList } from "@/components/session/useServerList";
import { clubsApi, type ClubCupSquad, type ClubDetails, type ClubItem } from "@/lib/clubs-api";
import { competitionsApi } from "@/lib/competitions-api";
import { gameDataApi } from "@/lib/game-data-api";
import { keepLastData } from "@/lib/keep-last-data";
import type { ServerData, ServerList } from "@/lib/server-list";
import { SERVER_URL } from "@/lib/server-url";

type LoadedList<Item> = {
  list: ServerList<Item>;
  reload: () => void;
};

type LoadedClub = {
  /** `null` when the club does not exist. */
  content: ServerData<ClubSummary | null>;
  /** Loads it again and keeps the current one on the screen, after a failure too. */
  refresh: () => Promise<void>;
  reload: () => void;
};

function toMockList<Item>(items: Item[]): LoadedList<Item> {
  return { list: { items, status: "ready" }, reload: () => {} };
}

function useServerClub(clubId: string): LoadedClub {
  const loadClub = useMemo(
    () =>
      keepLastData(async (signal): Promise<ClubSummary | null> => {
        const club: ClubDetails | null = await clubsApi.getClub(clubId, signal);

        return club && toClubSummary(club);
      }),
    [clubId],
  );
  const { content, refresh, reload } = useServerData(loadClub, "Não foi possível carregar o clube.");

  return {
    content: content.status === "ready" ? { data: content.data.data, status: "ready" } : content,
    refresh,
    reload,
  };
}

export const useClub: (clubId: string) => LoadedClub = SERVER_URL
  ? useServerClub
  : (clubId) => ({
    content: { data: getMockClub(clubId), status: "ready" },
    refresh: async () => {},
    reload: () => {},
  });

/** One item: the role of the logged in player in this club, or `null` when it is not a member. */
export const useViewerClubRole: (clubId: string) => LoadedList<string | null> = SERVER_URL
  ? (clubId) => usePlayerProfile(({ club }) => (club?.id === clubId ? club.role : null))
  : () => toMockList<string | null>(["president"]);

function useServerClubMembers(clubId: string): LoadedList<ClubMemberRow> {
  const loadMembers = useCallback(
    async (signal: AbortSignal): Promise<ClubMemberRow[]> => {
      const [members, levels] = await Promise.all([clubsApi.getMembers(clubId, signal), gameDataApi.getLevels(signal)]);

      return toClubMemberRows(members, levels);
    },
    [clubId],
  );

  return useServerList(loadMembers, "Não foi possível carregar os jogadores do clube.");
}

export const useClubMembers = SERVER_URL ? useServerClubMembers : () => toMockList(mockClubMembers);

/** One item, or none while no season was created. */
function useServerClubSeason(
  { division, id }: ClubSummary,
  loadSeasonCompetitions: LoadSeasonCompetitions,
): LoadedList<ClubSeason> {
  const loadSeason = useCallback(
    async (signal: AbortSignal): Promise<ClubSeason[]> => {
      const seasonCompetitions = await loadSeasonCompetitions(signal);

      if (!seasonCompetitions) {
        return [];
      }

      const { cups, leagues, season } = seasonCompetitions;
      // The backend creates one league in each season.
      const [league] = leagues;
      const [leagueSeason, ...cupRounds] = await Promise.all([
        league && division
          ? Promise.all([
            competitionsApi.getLeagueMatches(league.id, division.number, signal),
            competitionsApi.getLeagueStandings(league.id, signal),
          ])
          : null,
        ...cups.map((cup) => competitionsApi.getCupRounds(cup.id, signal)),
      ]);
      const [leagueMatches, divisionStandings] = leagueSeason ?? [[], []];
      const rounds = toRoundSchedules({
        cupBrackets: cups.map((cup, cupIndex) => ({ cup, rounds: cupRounds[cupIndex] })),
        currentRound: null,
        leagueDivision:
          league && division
            ? { divisionName: division.name, id: league.id, matches: leagueMatches, name: league.name }
            : null,
      });

      return [
        {
          results: toClubResults(rounds.flatMap((round) => round.matches), id),
          seasonName: season.name,
          standing: findClubStanding(divisionStandings, id),
        },
      ];
    },
    [division, id, loadSeasonCompetitions],
  );

  return useServerList(loadSeason, "Não foi possível carregar a temporada do clube.");
}

function useMockClubSeason({ id }: ClubSummary): LoadedList<ClubSeason> {
  const [season] = useState(() => getMockClubSeason(id, new Date()));

  return toMockList([season]);
}

export const useClubSeason = SERVER_URL ? useServerClubSeason : useMockClubSeason;

function useServerClubItems(clubId: string): LoadedList<ClubItem> {
  const loadItems = useCallback((signal: AbortSignal) => clubsApi.getItems(clubId, signal), [clubId]);

  return useServerList(loadItems, "Não foi possível carregar os itens do clube.");
}

export const useClubItems = SERVER_URL ? useServerClubItems : () => toMockList(mockClubItems);

/** One item, or none while the current season does not have the cup. */
function useServerClubCupSquad(
  clubId: string,
  loadSeasonCompetitions: LoadSeasonCompetitions,
): LoadedList<ClubCupSquad> {
  const loadSquad = useCallback(
    async (signal: AbortSignal): Promise<ClubCupSquad[]> => {
      const seasonCompetitions = await loadSeasonCompetitions(signal);
      const squadCup = seasonCompetitions?.cups.find((cup) => cup.name === SQUAD_CUP_NAME);

      return squadCup ? [await clubsApi.getCupSquad(clubId, squadCup.id, signal)] : [];
    },
    [clubId, loadSeasonCompetitions],
  );

  return useServerList(loadSquad, "Não foi possível carregar a escalação da copa.");
}

export const useClubCupSquad = SERVER_URL ? useServerClubCupSquad : () => toMockList([mockClubCupSquad]);
