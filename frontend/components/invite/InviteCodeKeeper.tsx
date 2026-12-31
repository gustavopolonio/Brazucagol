"use client";

import { useEffect } from "react";

import { keepInviteCode } from "@/lib/invite-code";
import { SERVER_URL } from "@/lib/server-url";

/** Keeps the code of an invite link opened in any screen, until the player is created: render it once. */
export function InviteCodeKeeper() {
  useEffect(() => {
    // Nobody is invited with mock data.
    const cleanUrl = SERVER_URL ? keepInviteCode(window.location.href, () => window.localStorage) : null;

    if (cleanUrl) {
      // With the state of Next.js, or "back" would not open this page again.
      window.history.replaceState(window.history.state, "", cleanUrl);
    }
  }, []);

  return null;
}
