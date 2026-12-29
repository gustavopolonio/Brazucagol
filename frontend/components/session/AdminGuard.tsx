"use client";

import Link from "next/link";
import type { ReactNode } from "react";

import { usePlayerSession } from "@/components/session/PlayerSessionProvider";
import { SessionGuard } from "@/components/session/SessionGuard";
import { SessionPanel } from "@/components/session/SessionPanel";

/**
 * Shows the administration only to an admin, who usually has no player (or to everyone, with mock data). It only
 * hides the screen: who protects the data is the API.
 */
export function AdminGuard({ children }: Readonly<{ children: ReactNode }>) {
  const { isAdmin, status } = usePlayerSession();

  switch (status) {
  case "mock":
  case "ready":
  case "withoutPlayer":
    return isAdmin ? children : <PageNotFound />;

  case "loading":
  case "loggedOut":
  case "unavailable":
    return <SessionGuard>{null}</SessionGuard>;
  }
}

/** Does not say that there is an administration here. */
function PageNotFound() {
  return (
    <SessionPanel title="Página não encontrada">
      <p>Esta página não existe.</p>
      <Link className="text-[var(--homepage-highlight-label)] underline" href="/">
        Voltar para o início
      </Link>
    </SessionPanel>
  );
}
