"use client";

import { Send } from "lucide-react";
import type { FormEvent } from "react";

import { useProfileMessage } from "@/components/profile/useProfileMessage";
import { Button } from "@/components/ui/Button";
import { MAX_CHAT_MESSAGE_LENGTH } from "@/lib/chat-api";

/** Sends a private message to the player of the profile. */
export function ProfileMessageForm({ playerId, playerName }: Readonly<{ playerId: string; playerName: string }>) {
  const { changeDraft, draft, failureMessage, isSending, isSent, send } = useProfileMessage(playerId);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    send();
  }

  return (
    <form className="space-y-3 p-4" onSubmit={handleSubmit}>
      <textarea
        aria-label={`Mensagem para ${playerName}`}
        className="min-h-28 w-full resize-none rounded-[16px] border border-(--homepage-panel-divider) bg-white/90 px-4 py-3 text-sm font-semibold text-(--homepage-panel-text-strong) outline-none transition placeholder:text-(--homepage-panel-text-muted) focus:border-(--homepage-highlight-border) focus:bg-white focus:shadow-[0_0_0_3px_rgba(238,248,208,0.85)]"
        maxLength={MAX_CHAT_MESSAGE_LENGTH}
        onChange={(event) => changeDraft(event.target.value)}
        placeholder={`Escreva uma mensagem para ${playerName}...`}
        value={draft}
      />

      {failureMessage ? (
        <p className="text-xs font-bold text-destructive" role="alert">
          {failureMessage}
        </p>
      ) : null}
      {isSent ? (
        <p className="text-xs font-bold text-(--homepage-highlight-label)" role="status">
          Mensagem enviada. A conversa está em Mensagens.
        </p>
      ) : null}

      {/* Not disabled while it sends: without the focus, the menu would close. */}
      <Button className="w-full justify-center gap-2" radius="xl" size="md" type="submit" variant="primary">
        <Send className="h-4 w-4" strokeWidth={2.5} />
        {isSending ? "Enviando..." : "Enviar mensagem"}
      </Button>
    </form>
  );
}
