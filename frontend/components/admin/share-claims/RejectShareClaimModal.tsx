"use client";

import { useState } from "react";

import { AdminField } from "@/components/admin/AdminField";
import { toSingleLineText } from "@/components/admin/chat/admin-chat-view";
import { ConfirmationModal } from "@/components/ui/ConfirmationModal";
import { Input } from "@/components/ui/Input";
import { MAX_REJECT_REASON_LENGTH, type AdminShareClaim } from "@/lib/admin-share-claims-api";

/** Render it only while it is open, so that it never starts with the reason of another claim. */
export function RejectShareClaimModal({
  claim: { instagramHandle, player },
  onCancel,
  onConfirm,
}: Readonly<{
  claim: AdminShareClaim;
  onCancel: () => void;
  onConfirm: (reason: string) => void;
}>) {
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState<string>();

  function handleConfirm() {
    const singleLineReason = toSingleLineText(reason);

    if (!singleLineReason) {
      setReasonError("Escreva o motivo.");
      return;
    }

    onConfirm(singleLineReason);
  }

  return (
    <ConfirmationModal
      confirmLabel="Recusar"
      message={`Recusar o compartilhamento de ${player.name} (@${instagramHandle})? Nada é entregue, e o jogador pode enviar de novo.`}
      onCancel={onCancel}
      onConfirm={handleConfirm}
      open
    >
      <AdminField error={reasonError} hint="Obrigatório. O jogador lê este motivo." label="Motivo">
        {(inputProps) => (
          <Input
            {...inputProps}
            autoComplete="off"
            maxLength={MAX_REJECT_REASON_LENGTH}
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
