"use client";

import Link from "next/link";
import type { ReactNode } from "react";

import { LoginPrompt } from "@/components/session/LoginPrompt";
import { LogoutButton } from "@/components/session/LogoutButton";
import { usePlayerSession } from "@/components/session/PlayerSessionProvider";
import { SessionPanel } from "@/components/session/SessionPanel";
import { Button } from "@/components/ui/Button";

/** Shows the game only to a logged in user with a player (or to everyone, with mock data). */
export function SessionGuard({ children }: Readonly<{ children: ReactNode }>) {
  const { isAdmin, reloadSession, status } = usePlayerSession();

  // The API does not let an admin create a player.
  if (isAdmin && status === "withoutPlayer") {
    return (
      <SessionPanel title="Administração">
        <p>Esta conta é de administrador e não entra em campo.</p>
        <Link className="text-[var(--homepage-highlight-label)] underline" href="/admin">
          Abrir a administração
        </Link>
        <LogoutButton label="Sair" />
      </SessionPanel>
    );
  }

  switch (status) {
  case "mock":
  case "ready":
    return children;

  case "loading":
    return (
      <SessionPanel title="BrazucaGOL">
        <p role="status">Carregando...</p>
      </SessionPanel>
    );

  case "loggedOut":
    return <LoginPrompt />;

  case "withoutPlayer":
    return (
      <SessionPanel title="Crie seu jogador">
        <p>Você ainda não tem um jogador. Crie o seu para entrar em campo.</p>
        {/* The screen that creates the player does not exist yet (#43). */}
        <Button className="rounded-full px-6 py-3 text-sm font-black" disabled variant="primary">
          Criar jogador (em breve)
        </Button>
        <LogoutButton label="Sair" />
      </SessionPanel>
    );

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
