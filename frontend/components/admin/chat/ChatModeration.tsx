"use client";

import { useState, type FormEvent } from "react";

import { AdminField } from "@/components/admin/AdminField";
import { AdminSection } from "@/components/admin/AdminSection";
import {
  getPlayerLabel,
  MUTE_DURATIONS,
  parseId,
  type ModeratedPlayer,
  type MuteDuration,
} from "@/components/admin/chat/admin-chat-view";
import { PlayerPicker } from "@/components/admin/chat/PlayerPicker";
import { useChatModeration } from "@/components/admin/chat/useChatModeration";
import { ActionFeedbackBox } from "@/components/ui/ActionFeedbackBox";
import { Button } from "@/components/ui/Button";
import { ConfirmationModal } from "@/components/ui/ConfirmationModal";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import type { ModeratedChatScope } from "@/lib/admin-chat-api";

const CHAT_LABELS: Record<ModeratedChatScope, string> = { club: "Chat de um clube", global: "Chat global" };

export function ChatModeration() {
  const { deleteMessage, feedback, mutePlayer, runningActionId, unmutePlayer } = useChatModeration();
  const isBusy = runningActionId !== null;

  return (
    <AdminSection title="Chat">
      <div className="space-y-6">
        {feedback ? <ActionFeedbackBox feedback={feedback} /> : null}
        <MuteForm isBusy={isBusy} onMute={mutePlayer} onUnmute={unmutePlayer} runningActionId={runningActionId} />
        <DeleteMessageForm
          isBusy={isBusy}
          isDeleting={runningActionId === "delete-message"}
          onDelete={deleteMessage}
        />
      </div>
    </AdminSection>
  );
}

function MuteForm({
  isBusy,
  onMute,
  onUnmute,
  runningActionId,
}: Readonly<{
  isBusy: boolean;
  onMute: (player: ModeratedPlayer, durationMilliseconds: number) => void;
  onUnmute: (player: ModeratedPlayer) => void;
  runningActionId: string | null;
}>) {
  const [player, setPlayer] = useState<ModeratedPlayer | null>(null);
  const [duration, setDuration] = useState<MuteDuration>(MUTE_DURATIONS[1]);
  const [isConfirming, setIsConfirming] = useState(false);

  function handleConfirm() {
    if (player) {
      onMute(player, duration.milliseconds);
    }

    setIsConfirming(false);
  }

  return (
    <div className="space-y-4">
      <h3 className="font-black text-[var(--homepage-panel-text-strong)]">Silenciar jogador</h3>
      <PlayerPicker isDisabled={isBusy} onChange={setPlayer} />
      <Select
        aria-label="Por quanto tempo"
        disabled={isBusy}
        onValueChange={(value) =>
          setDuration((currentDuration) => MUTE_DURATIONS.find((option) => option.value === value) ?? currentDuration)
        }
        options={MUTE_DURATIONS.map(({ label, value }) => ({ description: "Tempo sem escrever", label, value }))}
        value={duration.value}
      />
      <div className="flex flex-wrap gap-3">
        <Button
          className="rounded-full px-5 py-3 text-sm font-black"
          disabled={isBusy || !player}
          onClick={() => setIsConfirming(true)}
          variant="destructive"
        >
          {runningActionId === "mute" ? "Silenciando..." : "Silenciar"}
        </Button>
        <Button
          className="rounded-full px-5 py-3 text-sm font-black"
          disabled={isBusy || !player}
          onClick={() => player && onUnmute(player)}
          variant="secondary"
        >
          {runningActionId === "unmute" ? "Liberando..." : "Tirar o silêncio"}
        </Button>
      </div>

      <ConfirmationModal
        confirmLabel="Silenciar"
        message={`Silenciar ${player ? getPlayerLabel(player) : ""} por ${duration.label}? O jogador não vai poder escrever em nenhum chat, nem nas conversas privadas. Se já estiver silenciado, vale o novo prazo.`}
        onCancel={() => setIsConfirming(false)}
        onConfirm={handleConfirm}
        open={isConfirming}
      />
    </div>
  );
}

function DeleteMessageForm({
  isBusy,
  isDeleting,
  onDelete,
}: Readonly<{
  isBusy: boolean;
  isDeleting: boolean;
  onDelete: (scope: ModeratedChatScope, messageId: string, onDeleted: () => void) => void;
}>) {
  const [scope, setScope] = useState<ModeratedChatScope>("global");
  const [messageIdText, setMessageIdText] = useState("");
  const [isConfirming, setIsConfirming] = useState(false);
  const messageId = parseId(messageIdText);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsConfirming(true);
  }

  function handleConfirm() {
    if (messageId) {
      onDelete(scope, messageId, () => setMessageIdText(""));
    }

    setIsConfirming(false);
  }

  return (
    <form
      className="space-y-4 border-t border-[var(--homepage-panel-divider)] pt-6"
      noValidate
      onSubmit={handleSubmit}
    >
      <h3 className="font-black text-[var(--homepage-panel-text-strong)]">Apagar mensagem</h3>
      <Select
        aria-label="Chat da mensagem"
        disabled={isBusy}
        onValueChange={(value) => setScope(value === "club" ? "club" : "global")}
        options={[
          { label: CHAT_LABELS.global, value: "global" },
          { label: CHAT_LABELS.club, value: "club" },
        ]}
        value={scope}
      />
      <AdminField
        error={messageIdText.trim() && !messageId ? "Este código não é válido." : undefined}
        hint="As mensagens ainda não podem ser lidas por aqui: use o código que está no banco de dados."
        label="Código da mensagem"
      >
        {(inputProps) => (
          <Input
            {...inputProps}
            autoComplete="off"
            disabled={isBusy}
            onChange={(event) => setMessageIdText(event.target.value)}
            type="text"
            value={messageIdText}
          />
        )}
      </AdminField>
      <Button
        className="rounded-full px-5 py-3 text-sm font-black"
        disabled={isBusy || !messageId}
        type="submit"
        variant="destructive"
      >
        {isDeleting ? "Apagando..." : "Apagar mensagem"}
      </Button>

      <ConfirmationModal
        confirmLabel="Apagar mensagem"
        message={`Apagar a mensagem ${messageId ?? ""} (${CHAT_LABELS[scope]})? Não dá para desfazer por aqui.`}
        onCancel={() => setIsConfirming(false)}
        onConfirm={handleConfirm}
        open={isConfirming}
      />
    </form>
  );
}
