"use client";

import { useServerAction } from "@/components/session/useServerAction";
import { useServerData } from "@/components/session/useServerData";
import {
  availableTransferClubs,
  currentPlayerClub,
  playerTransferPassesCount,
} from "@/components/switch-club/switch-club-data";
import { toSwitchClubData, type ClubOption, type SwitchClubData } from "@/components/switch-club/switch-club-view";
import { getGameplayClient } from "@/lib/gameplay";
import { getPlayerProfileClient } from "@/lib/player-profile";
import type { ServerData } from "@/lib/server-list";
import { SERVER_URL } from "@/lib/server-url";
import { transferApi } from "@/lib/transfer-api";
import { getTransferErrorFeedback, getTransferredFeedback, type ActionFeedback } from "@/lib/transfer-messages";

type SwitchClub = {
  content: ServerData<SwitchClubData>;
  feedback: ActionFeedback | null;
  isSwitching: boolean;
  reload: () => void;
  switchClub: (club: ClubOption) => void;
};

async function loadSwitchClubData(signal: AbortSignal): Promise<SwitchClubData> {
  const [player, clubs] = await Promise.all([transferApi.getPlayer(signal), transferApi.getClubs(signal)]);

  return toSwitchClubData(player, clubs);
}

function useServerSwitchClub(): SwitchClub {
  const { content, refresh, reload } = useServerData(
    loadSwitchClubData,
    "Não foi possível carregar os clubes e os seus passes.",
  );
  const { feedback, run, runningActionId } = useServerAction(refresh);

  return {
    content,
    feedback,
    isSwitching: runningActionId !== null,
    reload,
    switchClub: (club) =>
      run(club.id, () =>
        transferApi.switchClub(club.id).then(
          (takesEffectNextRound) => {
            getGameplayClient()?.refreshCurrentMatch();
            // The header shows the club.
            getPlayerProfileClient()?.refresh();
            return getTransferredFeedback(club.name, takesEffectNextRound);
          },
          (error: unknown) => getTransferErrorFeedback("switchClub", error),
        ),
      ),
  };
}

const MOCK_SWITCH_CLUB: SwitchClub = {
  content: {
    data: {
      clubs: availableTransferClubs.map((club) => ({ ...club, description: club.shortName })),
      currentClub: currentPlayerClub,
      currentClubRole: "player",
      nextClubName: null,
      transferPassesCount: playerTransferPassesCount,
    },
    status: "ready",
  },
  feedback: null,
  isSwitching: false,
  reload: () => {},
  switchClub: () => {},
};

export const useSwitchClub = SERVER_URL ? useServerSwitchClub : () => MOCK_SWITCH_CLUB;
