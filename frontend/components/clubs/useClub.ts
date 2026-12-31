"use client";

import { useCallback, useMemo, useState } from "react";

import {
  getMockClub,
  getMockClubSeason,
  mockClubCupSquad,
  mockClubInventory,
  mockClubMembers,
  mockCups,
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
import { getSquadCups, type LoadSeasonCompetitions } from "@/components/clubs/season-competitions";
import { toRoundSchedules } from "@/components/rounds/rounds-view";
import { usePlayerProfile } from "@/components/session/usePlayerProfile";
import { useServerData } from "@/components/session/useServerData";
import { useServerList } from "@/components/session/useServerList";
import { clubsApi, type ClubCupSquad, type ClubDetails } from "@/lib/clubs-api";
import { competitionsApi, type Cup } from "@/lib/competitions-api";
import { gameDataApi } from "@/lib/game-data-api";
import type { ItemInventory } from "@/lib/inventory-api";
import { keepLastData } from "@/lib/keep-last-data";
import type { ServerData, ServerList } from "@/lib/server-list";
import { SERVER_URL } from "@/lib/server-url";

type LoadedList<Item> = {
  list: ServerList<Item>;
  reload: () => void;
};

type LoadedData<Data> = {
  content: ServerData<Data>;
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

type LoadedClubItems = LoadedData<ItemInventory> & {
  /** Loads them again and keeps the current ones on the screen until then. */
  refresh: () => Promise<void>;
};

function useServerClubItems(clubId: string): LoadedClubItems {
  const loadItems = useCallback((signal: AbortSignal) => clubsApi.getItems(clubId, signal), [clubId]);

  return useServerData(loadItems, "Não foi possível carregar os itens do clube.");
}

export const useClubItems: (clubId: string) => LoadedClubItems = SERVER_URL
  ? useServerClubItems
  : () => ({ content: { data: mockClubInventory, status: "ready" }, refresh: async () => {}, reload: () => {} });

function useServerSquadCups(loadSeasonCompetitions: LoadSeasonCompetitions): LoadedList<Cup> {
  const loadSquadCups = useCallback(
    async (signal: AbortSignal): Promise<Cup[]> => getSquadCups((await loadSeasonCompetitions(signal))?.cups ?? []),
    [loadSeasonCompetitions],
  );

  return useServerList(loadSquadCups, "Não foi possível carregar a escalação da copa.");
}

/** The cups with squads of the current season. */
export const useSquadCups = SERVER_URL ? useServerSquadCups : () => toMockList(getSquadCups(mockCups));

function useServerClubCupSquad(clubId: string, cupId: string): LoadedData<ClubCupSquad> {
  const loadSquad = useCallback(
    (signal: AbortSignal) => clubsApi.getCupSquad(clubId, cupId, signal),
    [clubId, cupId],
  );

  return useServerData(loadSquad, "Não foi possível carregar a escalação da copa.");
}

export const useClubCupSquad: (clubId: string, cupId: string) => LoadedData<ClubCupSquad> = SERVER_URL
  ? useServerClubCupSquad
  : () => ({ content: { data: mockClubCupSquad, status: "ready" }, reload: () => {} });
