"use client";

import { useCallback } from "react";

import { mockClubChoices, mockClubDetails } from "@/components/create-player/create-player-data";
import {
  getCreatePlayerRefusal,
  PLAYER_CREATED_ANSWER,
  toClubChoice,
  type ClubChoice,
  type CreatePlayerStep,
} from "@/components/create-player/create-player-view";
import { usePlayerSession } from "@/components/session/PlayerSessionProvider";
import { useServerAction } from "@/components/session/useServerAction";
import { useServerData } from "@/components/session/useServerData";
import { useServerList } from "@/components/session/useServerList";
import { createPlayerApi, type ClubDetails, type NewPlayer } from "@/lib/create-player-api";
import type { ServerData, ServerList } from "@/lib/server-list";
import { SERVER_URL } from "@/lib/server-url";
import type { ActionFeedback } from "@/lib/transfer-messages";

type CreatePlayer = {
  clubList: ServerList<ClubChoice>;
  /** `onAnswer` receives the step where the player goes. Does nothing while another request is running. */
  createPlayer: (newPlayer: NewPlayer, onAnswer: (step: CreatePlayerStep) => void) => void;
  /** About the last answer of the server. */
  feedback: ActionFeedback | null;
  isCreating: boolean;
  reloadClubs: () => void;
};

type LoadedClubDetails = {
  content: ServerData<ClubDetails>;
  reload: () => void;
};

async function loadClubChoices(signal: AbortSignal): Promise<ClubChoice[]> {
  return (await createPlayerApi.getClubs(signal)).map(toClubChoice);
}

function useServerCreatePlayer(): CreatePlayer {
  const { reloadSession } = usePlayerSession();
  const { list, reload } = useServerList(loadClubChoices, "Não foi possível carregar os clubes.");
  // The session tells if there is a player now, also when the answer did not arrive: `SessionGuard` then opens the game.
  const { feedback, run, runningActionId } = useServerAction(async () => reloadSession());

  return {
    clubList: list,
    createPlayer: (newPlayer, onAnswer) =>
      run("createPlayer", async () => {
        const { step, text } = await createPlayerApi
          .createPlayer(newPlayer)
          .then(() => PLAYER_CREATED_ANSWER, getCreatePlayerRefusal);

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
  feedback: null,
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
