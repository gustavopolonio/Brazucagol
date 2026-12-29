"use client";

import { useState } from "react";

import { SessionPanel } from "@/components/session/SessionPanel";
import { Button } from "@/components/ui/Button";
import { signIn } from "@/lib/auth-client";

/** Only rendered in the browser, after the session was loaded. */
export function LoginPrompt() {
  const [isRedirecting, setIsRedirecting] = useState(false);
  // Better Auth comes back from a failed Google login with `?error=<code>`.
  const [hasFailed, setHasFailed] = useState(() => new URLSearchParams(window.location.search).has("error"));

  async function handleGoogleLogin() {
    // Absolute, because a relative URL would be opened in the API origin.
    const returnUrl = `${window.location.origin}${window.location.pathname}`;

    setHasFailed(false);
    setIsRedirecting(true);

    const isRedirected = await signIn
      .social({ callbackURL: returnUrl, errorCallbackURL: returnUrl, provider: "google" })
      .then(({ error }) => !error, () => false);

    if (!isRedirected) {
      setHasFailed(true);
      setIsRedirecting(false);
    }
  }

  return (
    <SessionPanel title="Entrar">
      <p>Entre com a sua conta para jogar.</p>
      {hasFailed ? (
        <p className="text-sm text-destructive" role="alert">
          Não foi possível entrar. Tente novamente.
        </p>
      ) : null}
      <Button
        className="rounded-full px-6 py-3 text-sm font-black"
        disabled={isRedirecting}
        onClick={handleGoogleLogin}
        variant="primary"
      >
        {isRedirecting ? "Abrindo o Google..." : "Entrar com o Google"}
      </Button>
    </SessionPanel>
  );
}
