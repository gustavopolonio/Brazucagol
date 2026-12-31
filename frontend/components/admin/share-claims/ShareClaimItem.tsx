"use client";

import { useState } from "react";

import { getApprovalMessage, getSentAtText } from "@/components/admin/share-claims/admin-share-claims-view";
import { RejectShareClaimModal } from "@/components/admin/share-claims/RejectShareClaimModal";
import { Button } from "@/components/ui/Button";
import { ConfirmationModal } from "@/components/ui/ConfirmationModal";
import type { AdminShareClaim } from "@/lib/admin-share-claims-api";
import { getInstagramProfileUrl } from "@/lib/instagram";

const BUTTON_CLASS_NAME = "rounded-full px-4 py-1.5 text-sm font-black";

export function ShareClaimItem({
  claim,
  isBusy,
  onApprove,
  onReject,
}: Readonly<{
  claim: AdminShareClaim;
  isBusy: boolean;
  onApprove: (claim: AdminShareClaim) => void;
  onReject: (claim: AdminShareClaim, reason: string) => void;
}>) {
  const [openModal, setOpenModal] = useState<"approve" | "reject" | null>(null);
  const { instagramHandle, player } = claim;

  function closeModal() {
    setOpenModal(null);
  }

  return (
    <li className="space-y-3 rounded-[18px] border border-[var(--homepage-panel-divider)] bg-white p-3">
      <div>
        <h3 className="font-black wrap-anywhere text-[var(--homepage-panel-text-strong)]">{player.name}</h3>
        {player.isDeleted ? (
          // The deletion of the account replaced the profile with a text that is not one
          <p className="font-black wrap-anywhere text-[var(--homepage-panel-text)]">@{instagramHandle}</p>
        ) : (
          <a
            className="font-black wrap-anywhere text-[var(--homepage-highlight-label)] underline"
            href={getInstagramProfileUrl(instagramHandle)}
            rel="noreferrer"
            target="_blank"
          >
            @{instagramHandle}
          </a>
        )}
        <p className="text-sm font-semibold text-[var(--homepage-panel-text)]">{getSentAtText(claim)}</p>
        {player.isDeleted ? (
          <p className="text-sm font-semibold text-destructive">
            Este jogador foi apagado, então não pode receber o VIP: o compartilhamento só pode ser recusado.
          </p>
        ) : null}
      </div>

      <div className="flex flex-wrap gap-2">
        <Button
          aria-label={`Aprovar o compartilhamento de ${player.name}`}
          className={BUTTON_CLASS_NAME}
          disabled={isBusy || player.isDeleted}
          onClick={() => setOpenModal("approve")}
          variant="primary"
        >
          Aprovar
        </Button>
        <Button
          aria-label={`Recusar o compartilhamento de ${player.name}`}
          className={BUTTON_CLASS_NAME}
          disabled={isBusy}
          onClick={() => setOpenModal("reject")}
          variant="secondary"
        >
          Recusar
        </Button>
      </div>

      <ConfirmationModal
        confirmLabel="Aprovar"
        message={getApprovalMessage(claim)}
        onCancel={closeModal}
        onConfirm={() => {
          closeModal();
          onApprove(claim);
        }}
        open={openModal === "approve"}
      />
      {openModal === "reject" ? (
        <RejectShareClaimModal
          claim={claim}
          onCancel={closeModal}
          onConfirm={(reason) => {
            closeModal();
            onReject(claim, reason);
          }}
        />
      ) : null}
    </li>
  );
}
