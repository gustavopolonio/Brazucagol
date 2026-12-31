"use client";

import { useState, useSyncExternalStore } from "react";

import { mockInvite } from "@/components/invite/invite-data";
import { copyInviteLink, shareInviteLink } from "@/components/invite/invite-view";
import { useServerData } from "@/components/session/useServerData";
import { inviteApi, type PlayerInvite } from "@/lib/invite-api";
import { getInviteLink } from "@/lib/invite-code";
import type { ServerData } from "@/lib/server-list";
import { SERVER_URL } from "@/lib/server-url";
import type { ActionFeedback } from "@/lib/transfer-messages";

type Invite = {
  content: ServerData<PlayerInvite>;
  reload: () => void;
};

const loadInvite = (signal: AbortSignal) => inviteApi.getInvite(signal);

function useServerInvite(): Invite {
  return useServerData(loadInvite, "Não foi possível carregar o seu convite.");
}

const MOCK_INVITE: Invite = {
  content: { data: mockInvite, status: "ready" },
  reload: () => {},
};

export const useInvite: () => Invite = SERVER_URL ? useServerInvite : () => MOCK_INVITE;

function subscribeToNothing() {
  return () => {};
}

/** The link of the player, and what the browser can do with it. */
export function useInviteLink(code: string) {
  const [feedback, setFeedback] = useState<ActionFeedback | null>(null);
  // With mock data the screen is also rendered on the server, which knows neither the address nor the browser.
  const origin = useSyncExternalStore(subscribeToNothing, () => window.location.origin, () => "");
  const canShare = useSyncExternalStore(subscribeToNothing, () => typeof navigator.share === "function", () => false);
  const link = getInviteLink(origin, code);

  return {
    canShare,
    copy: async () => setFeedback(await copyInviteLink(link, navigator.clipboard)),
    feedback,
    link,
    share: async () => setFeedback(await shareInviteLink(link, (data) => navigator.share(data))),
  };
}
