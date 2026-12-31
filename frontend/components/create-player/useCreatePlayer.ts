"use client";

import { useCallback } from "react";

import { mockClubChoices, mockClubDetails } from "@/components/create-player/create-player-data";
import {
  getCreatePlayerRefusal,
  getPlayerCreatedAnswer,
  toClubChoice,
  type ClubChoice,
  type CreatePlayerStep,
} from "@/components/create-player/create-player-view";
import { usePlayerSession } from "@/components/session/PlayerSessionProvider";
import { useServerAction } from "@/components/session/useServerAction";
import { useServerData } from "@/components/session/useServerData";
import { useServerList } from "@/components/session/useServerList";
import { createPlayerApi, type ClubDetails, type NewPlayer } from "@/lib/create-player-api";
import { findInviteCode, forgetInviteCode } from "@/lib/invite-code";
import type { ServerData, ServerList } from "@/lib/server-list";
import { SERVER_URL } from "@/lib/server-url";
import type { ActionFeedback } from "@/lib/transfer-messages";
import { useAvatarDraftStore } from "@/stores/avatarDraftStore";

/** What the player chooses. The invite code comes from the link that was opened before. */
type ChosenPlayer = Omit<NewPlayer, "inviteCode">;

type CreatePlayer = {
  clubList: ServerList<ClubChoice>;
  /** `onAnswer` receives the step where the player goes. Does nothing while another request is running. */
  createPlayer: (newPlayer: ChosenPlayer, onAnswer: (step: CreatePlayerStep) => void) => void;
  /** About the last answer of the server. */
  feedback: ActionFeedback | null;
  isCreating: boolean;
  reloadClubs: () => void;
};

type LoadedClubDetails = {
  content: ServerData<ClubDetails>;
  reload: () => void;
};

const getInviteStorage = () => window.localStorage;

async function loadClubChoices(signal: AbortSignal): Promise<ClubChoice[]> {
  return (await createPlayerApi.getClubs(signal)).map(toClubChoice);
}

function useServerCreatePlayer(): CreatePlayer {
  const { reloadSession } = usePlayerSession();
  const { list, reload } = useServerList(loadClubChoices, "Não foi possível carregar os clubes.");
  // Without a refresh: only a refusal loads the session again, because the game would open over the answer.
  const { feedback, run, runningActionId } = useServerAction(async () => {});

  return {
    clubList: list,
    createPlayer: (newPlayer, onAnswer) =>
      run("createPlayer", async () => {
        // A new player reads about the free pass, and opens the game with the button of the "created" step.
        const inviteCode = findInviteCode(window.location.href, getInviteStorage);
        const { step, text } = await createPlayerApi.createPlayer({ ...newPlayer, inviteCode }).then(
          (isFreeTransferPassGranted) => {
            // The player has this look now. Kept, the draft would open the editor in `/perfil`.
            useAvatarDraftStore.getState().clearDraft();
            return getPlayerCreatedAnswer(isFreeTransferPassGranted);
          },
          (error) => {
            // There may be a player anyway, for example when the answer did not arrive: `SessionGuard` then opens the game.
            reloadSession();
            return getCreatePlayerRefusal(error);
          },
        );

        if (step === "created") {
          // The account has a player, now or from before, so the invite cannot be used anymore.
          forgetInviteCode(getInviteStorage);
        }

        onAnswer(step);
        return { text, tone: step === "created" ? "success" : "error" };
      }),
    feedback,
    isCreating: runningActionId !== null,
    reloadClubs: reload,
  };
}

const MOCK_CREATE_PLAYER: CreatePlayer = {
  clubList: { items: mockClubChoices, status: "ready" },
  createPlayer: (_newPlayer, onAnswer) => onAnswer("created"),
  feedback: { text: getPlayerCreatedAnswer(true).text, tone: "success" },
  isCreating: false,
  reloadClubs: () => {},
};

function useServerClubDetails(clubId: string): LoadedClubDetails {
  const loadClubDetails = useCallback((signal: AbortSignal) => createPlayerApi.getClubDetails(clubId, signal), [clubId]);

  return useServerData(loadClubDetails, "Não foi possível carregar os detalhes do clube.");
}

const MOCK_CLUB_DETAILS: LoadedClubDetails = {
  content: { data: mockClubDetails, status: "ready" },
  reload: () => {},
};

export const useCreatePlayer = SERVER_URL ? useServerCreatePlayer : () => MOCK_CREATE_PLAYER;

/** Render the component that uses it with the club as `key`, so that another club starts from "loading". */
export const useClubDetails = SERVER_URL ? useServerClubDetails : () => MOCK_CLUB_DETAILS;
