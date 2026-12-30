"use client";

import { useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";

import { CreatePlayerScreen } from "@/components/create-player/CreatePlayerScreen";
import { LoginPrompt } from "@/components/session/LoginPrompt";
import { usePlayerSession } from "@/components/session/PlayerSessionProvider";
import { SessionPanel } from "@/components/session/SessionPanel";
import { Button } from "@/components/ui/Button";

/** An admin does not play: the API refuses everything of the game to this account. */
function AdministrationRedirect() {
  const router = useRouter();

  useEffect(() => router.replace("/admin"), [router]);

  return (
    <SessionPanel title="Administração">
      <p role="status">Abrindo a administração...</p>
    </SessionPanel>
  );
}

/** Shows the game only to a logged in user with a player (or to everyone, with mock data). */
export function SessionGuard({ children }: Readonly<{ children: ReactNode }>) {
  const { reloadSession, status } = usePlayerSession();

  switch (status) {
  case "mock":
  case "ready":
    return children;

  case "admin":
    return <AdministrationRedirect />;

  case "loading":
    return (
      <SessionPanel title="BrazucaGOL">
        <p role="status">Carregando...</p>
      </SessionPanel>
    );

  case "loggedOut":
    return <LoginPrompt />;

  case "withoutPlayer":
    return <CreatePlayerScreen />;

  case "unavailable":
    return (
      <SessionPanel title="Sem conexão">
        <p role="alert">Não foi possível falar com o servidor.</p>
        <Button className="rounded-full px-6 py-3 text-sm font-black" onClick={reloadSession} variant="primary">
          Tentar novamente
        </Button>
      </SessionPanel>
    );
  }
}
