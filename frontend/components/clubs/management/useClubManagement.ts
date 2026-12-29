"use client";

import { useCallback, useRef, useState } from "react";

import { mockManagementLoaders } from "@/components/clubs/management/management-data";
import { serverManagementLoaders } from "@/components/clubs/management/management-loaders";
import type { LoadSeasonCompetitions } from "@/components/clubs/season-competitions";
import { useServerAction } from "@/components/session/useServerAction";
import { useServerData } from "@/components/session/useServerData";
import { useServerList } from "@/components/session/useServerList";
import { getClubManagementErrorFeedback, type ClubManagementAction } from "@/lib/club-management-messages";
import { getPlayerProfileClient } from "@/lib/player-profile";
import { SERVER_URL } from "@/lib/server-url";

const loaders = SERVER_URL ? serverManagementLoaders : mockManagementLoaders;

type ManagementRequest = {
  action: ClubManagementAction;
  onSuccess?: () => void;
  send: () => Promise<void>;
  successText: string;
};

/** What a tab of the management needs to send its actions. */
export type ManagementAction = {
  isBusy: boolean;
  runAction: (request: ManagementRequest) => void;
  runningActionId: string | null;
};

/**
 * Runs one action at a time in all the tabs of the management, and then loads what it may have changed. With mock
 * data the actions do nothing. It lives outside the tabs, because a tab closes when the player loses its role.
 */
export function useManagementActions(refreshClub: () => Promise<void>) {
  const refreshTabRef = useRef(async () => {});
  const { feedback, run, runningActionId } = useServerAction(async () => {
    // The tabs of the club are the ones of the role in the profile.
    getPlayerProfileClient()?.refresh();
    await Promise.all([refreshTabRef.current(), refreshClub()]);
  });

  return {
    feedback,
    /** `refreshTab` loads again what is on the screen of the tab. */
    getTabAction: (refreshTab: () => Promise<void>): ManagementAction => ({
      isBusy: runningActionId !== null,
      runAction: ({ action, onSuccess, send, successText }) => {
        if (!SERVER_URL) {
          return;
        }

        run(action, () => {
          refreshTabRef.current = refreshTab;

          return send().then(
            () => {
              onSuccess?.();
              return { text: successText, tone: "success" };
            },
            (error: unknown) => getClubManagementErrorFeedback(action, error),
          );
        });
      },
      runningActionId,
    }),
  };
}

export type GetTabAction = ReturnType<typeof useManagementActions>["getTabAction"];

export function useClubRoles(clubId: string) {
  const loadRoles = useCallback((signal: AbortSignal) => loaders.loadRoles(clubId, signal), [clubId]);

  return useServerData(loadRoles, "Não foi possível carregar os cargos do clube.");
}

export function useClubGifts(clubId: string) {
  const loadGifts = useCallback((signal: AbortSignal) => loaders.loadGifts(clubId, signal), [clubId]);

  return useServerData(loadGifts, "Não foi possível carregar os itens do clube.");
}

export function useStoreItems() {
  return useServerList(loaders.loadStoreItems, "Não foi possível carregar a loja.");
}

export function useClubMovements(clubId: string) {
  const loadMovements = useCallback((signal: AbortSignal) => loaders.loadMovements(clubId, signal), [clubId]);

  return useServerList(loadMovements, "Não foi possível carregar as movimentações do clube.");
}

export function useCupSquadEditor(clubId: string, loadSeasonCompetitions: LoadSeasonCompetitions) {
  const loadCupSquad = useCallback(
    (signal: AbortSignal) => loaders.loadCupSquad(clubId, loadSeasonCompetitions, signal),
    [clubId, loadSeasonCompetitions],
  );

  return useServerData(loadCupSquad, "Não foi possível carregar a escalação da copa.");
}

export function useClubSentProposals(clubId: string) {
  const [pagesCount, setPagesCount] = useState(1);
  const loadSentProposals = useCallback(
    (signal: AbortSignal) => loaders.loadSentProposals(clubId, pagesCount, signal),
    [clubId, pagesCount],
  );
  const { content, reload } = useServerData(loadSentProposals, "Não foi possível carregar as propostas do clube.");

  return {
    content,
    reload,
    showMore: () => setPagesCount((currentPagesCount) => currentPagesCount + 1),
    isLoadingMore: content.status === "ready" && content.data.loadedPagesCount < pagesCount,
  };
}
