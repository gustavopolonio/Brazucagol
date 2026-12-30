"use client";

import { useState } from "react";

import { AdminField } from "@/components/admin/AdminField";
import {
  MUTE_DURATIONS,
  toSingleLineText,
  type ModeratedPlayer,
  type MuteDuration,
} from "@/components/admin/chat/admin-chat-view";
import { ConfirmationModal } from "@/components/ui/ConfirmationModal";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { MAX_MUTE_REASON_LENGTH, type NewChatMute } from "@/lib/admin-chat-api";

/** Render it only while it is open, so that it never starts with the reason of another player. */
export function MutePlayerModal({
  onCancel,
  onConfirm,
  player,
}: Readonly<{
  onCancel: () => void;
  onConfirm: (chatMute: NewChatMute) => void;
  player: ModeratedPlayer;
}>) {
  const [duration, setDuration] = useState<MuteDuration>(MUTE_DURATIONS[1]);
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState<string>();

  function handleConfirm() {
    const singleLineReason = toSingleLineText(reason);

    if (!singleLineReason) {
      setReasonError("Escreva o motivo.");
      return;
    }

    onConfirm({ reason: singleLineReason, until: new Date(Date.now() + duration.milliseconds) });
  }

  return (
    <ConfirmationModal
      confirmLabel="Silenciar"
      message={`Silenciar ${player.name}? O jogador não vai poder escrever em nenhum chat, nem nas conversas privadas. Se já estiver silenciado, valem o novo prazo e o novo motivo.`}
      onCancel={onCancel}
      onConfirm={handleConfirm}
      open
    >
      <Select
        aria-label="Por quanto tempo"
        onValueChange={(value) => setDuration(MUTE_DURATIONS.find((option) => option.value === value) ?? duration)}
        options={MUTE_DURATIONS.map(({ label, value }) => ({ description: "Tempo sem escrever", label, value }))}
        value={duration.value}
      />
      <AdminField
        error={reasonError}
        hint="Obrigatório. Só os administradores veem o motivo."
        label="Motivo"
      >
        {(inputProps) => (
          <Input
            {...inputProps}
            autoComplete="off"
            maxLength={MAX_MUTE_REASON_LENGTH}
            onChange={(event) => {
              setReason(event.target.value);
              setReasonError(undefined);
            }}
            required
            type="text"
            value={reason}
          />
        )}
      </AdminField>
    </ConfirmationModal>
  );
}
