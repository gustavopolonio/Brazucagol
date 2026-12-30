"use client";

import { useEffect, useEffectEvent, useState } from "react";

import { mockAdminSeasonsApi } from "@/components/admin/seasons/admin-seasons-data";
import { useAdminList } from "@/components/admin/useAdminList";
import { usePlayerSession } from "@/components/session/PlayerSessionProvider";
import { useServerAction } from "@/components/session/useServerAction";
import { availableTransferClubs } from "@/components/switch-club/switch-club-data";
import type { SeasonAction } from "@/lib/admin-messages";
import { getSeasonErrorText, getSeasonPreviewErrorText, isRolloverBlock } from "@/lib/admin-season-messages";
import { adminSeasonsApi, type AdminSeason, type AdminSeasonsApi } from "@/lib/admin-seasons-api";
import { SERVER_URL } from "@/lib/server-url";
import { isSessionRefusal } from "@/lib/session-refusal";
import { transferApi } from "@/lib/transfer-api";

export const seasonsApi: AdminSeasonsApi = SERVER_URL ? adminSeasonsApi : mockAdminSeasonsApi;

/** Every active club, in alphabetical order. */
export const loadActiveClubs: (signal: AbortSignal) => Promise<{ id: string; name: string }[]> = SERVER_URL
  ? transferApi.getClubs
  : async () => availableTransferClubs;

export type SeasonActionRequest = {
  /** Returns what to say when the server confirmed. */
  action: () => Promise<string>;
  /** Called when the server confirmed. */
  onDone?: () => void;
  /** Called when the server only accepts the action with `skipRollover`. */
  onRolloverBlocked?: () => void;
  seasonAction: SeasonAction;
};

/** Runs one action at a time. It only ends when the seasons were loaded again. */
export function useAdminSeasons() {
  const listState = useAdminList<AdminSeason>(
    seasonsApi.getLatestSeasons,
    "Não foi possível carregar as temporadas.",
  );
  const { feedback, run, runningActionId } = useServerAction(listState.refresh);

  return {
    feedback,
    isBusy: runningActionId !== null,
    listState,
    runAction: ({ action, onDone, onRolloverBlocked, seasonAction }: SeasonActionRequest): void =>
      run(seasonAction, async () => {
        try {
          const text = await action();
          onDone?.();

          return { text, tone: "success" };
        } catch (error) {
          if (isRolloverBlock(error)) {
            onRolloverBlocked?.();
          }

          return { text: getSeasonErrorText(seasonAction, error), tone: "error" };
        }
      }),
  };
}

type SeasonPreviewState<Preview> =
  | { isRolloverBlocked: boolean; message: string; status: "failed" }
  | { preview: Preview; status: "ready" }
  | { status: "loading" };

export type LoadSeasonPreview<Preview> = (skipRollover: boolean, signal: AbortSignal) => Promise<Preview>;

/** Loads what an action would do, without saving it, when the component opens. */
export function useSeasonPreview<Preview>(loadPreview: LoadSeasonPreview<Preview>, seasonAction: SeasonAction) {
  const { reloadSession } = usePlayerSession();
  const [state, setState] = useState<SeasonPreviewState<Preview>>({ status: "loading" });
  const [request, setRequest] = useState({ skipRollover: false });
  const startLoading = useEffectEvent(loadPreview);

  const handleFailure = useEffectEvent((error: unknown) => {
    setState({
      isRolloverBlocked: isRolloverBlock(error),
      message: getSeasonPreviewErrorText(seasonAction, error),
      status: "failed",
    });

    // `AdminGuard` asks for the login, or hides the screen, only if the session really changed.
    if (isSessionRefusal(error)) {
      reloadSession();
    }
  });

  useEffect(() => {
    const abortController = new AbortController();
    const { signal } = abortController;

    startLoading(request.skipRollover, signal).then(
      (preview) => {
        if (!signal.aborted) {
          setState({ preview, status: "ready" });
        }
      },
      (error: unknown) => {
        if (!signal.aborted) {
          handleFailure(error);
        }
      },
    );

    return () => abortController.abort();
  }, [request]);

  return {
    load: (skipRollover: boolean) => {
      setState({ status: "loading" });
      setRequest({ skipRollover });
    },
    skipRollover: request.skipRollover,
    state,
  };
}
