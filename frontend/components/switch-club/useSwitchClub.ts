"use client";

import { useServerAction } from "@/components/session/useServerAction";
import { useServerData } from "@/components/session/useServerData";
import { buyStoreItem } from "@/components/store/buy-store-item";
import {
  availableTransferClubs,
  currentPlayerClub,
  playerTransferPassesCount,
  transferPassOffer,
} from "@/components/switch-club/switch-club-data";
import {
  toSwitchClubData,
  toTransferPassOffer,
  type ClubOption,
  type SwitchClubData,
  type TransferPassOffer,
} from "@/components/switch-club/switch-club-view";
import { getGameplayClient } from "@/lib/gameplay";
import { getPlayerProfileClient } from "@/lib/player-profile";
import type { ServerData } from "@/lib/server-list";
import { SERVER_URL } from "@/lib/server-url";
import { isSessionRefusal } from "@/lib/session-refusal";
import { storeApi, type CoinStoreItem } from "@/lib/store-api";
import { transferApi } from "@/lib/transfer-api";
import { getTransferErrorFeedback, getTransferredFeedback, type ActionFeedback } from "@/lib/transfer-messages";

export const BUY_PASS_ACTION_ID = "buyTransferPass";
export const SWITCH_CLUB_ACTION_ID = "switchClub";

type SwitchClub = {
  buyTransferPass: (item: CoinStoreItem, quantity: number) => void;
  content: ServerData<SwitchClubData>;
  feedback: ActionFeedback | null;
  reload: () => void;
  /** Nothing else can be sent until the server answered and the screen was updated. */
  runningActionId: string | null;
  switchClub: (club: ClubOption) => void;
};

async function loadTransferPassOffer(signal: AbortSignal): Promise<TransferPassOffer> {
  try {
    const [items, coins] = await Promise.all([storeApi.getItems(signal), storeApi.getCoins(signal)]);

    return toTransferPassOffer(items, coins);
  } catch (error) {
    if (isSessionRefusal(error)) {
      throw error;
    }

    return { status: "unavailable" };
  }
}

async function loadSwitchClubData(signal: AbortSignal): Promise<SwitchClubData> {
  const [player, clubs, offer] = await Promise.all([
    transferApi.getPlayer(signal),
    transferApi.getClubs(signal),
    loadTransferPassOffer(signal),
  ]);

  return toSwitchClubData(player, clubs, offer);
}

function useServerSwitchClub(): SwitchClub {
  const { content, refresh, reload } = useServerData(
    loadSwitchClubData,
    "Não foi possível carregar os clubes e os seus passes.",
  );
  const { feedback, run, runningActionId } = useServerAction(refresh);

  return {
    buyTransferPass: (item, quantity) => run(BUY_PASS_ACTION_ID, () => buyStoreItem(item, quantity)),
    content,
    feedback,
    reload,
    runningActionId,
    switchClub: (club) =>
      run(SWITCH_CLUB_ACTION_ID, () =>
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
  buyTransferPass: () => {},
  content: {
    data: {
      clubs: availableTransferClubs.map((club) => ({ ...club, description: club.shortName })),
      currentClub: currentPlayerClub,
      currentClubRole: "player",
      nextClubName: null,
      transferPassOffer,
      transferPassesCount: playerTransferPassesCount,
    },
    status: "ready",
  },
  feedback: null,
  reload: () => {},
  runningActionId: null,
  switchClub: () => {},
};

export const useSwitchClub = SERVER_URL ? useServerSwitchClub : () => MOCK_SWITCH_CLUB;
