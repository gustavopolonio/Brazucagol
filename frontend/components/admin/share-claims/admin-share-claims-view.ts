import type { AdminShareClaim } from "@/lib/admin-share-claims-api";

import { brasiliaTimeLabel, formatBrasiliaDateTime } from "../../../lib/brasiliaTime.ts";

export function getSentAtText({ createdAt }: AdminShareClaim): string {
  return `Enviado em ${formatBrasiliaDateTime(new Date(createdAt))} ${brasiliaTimeLabel}`;
}

export function getApprovalMessage({ instagramHandle, player }: AdminShareClaim): string {
  return `Aprovar o compartilhamento de ${player.name} (@${instagramHandle})? O jogador recebe 1 VIP de 24 horas, que não expira, e não dá para desfazer.`;
}

/** `isRepeated`: another admin, or an earlier try without an answer, had already approved it. */
export function getApprovedText({ player }: AdminShareClaim, isRepeated: boolean): string {
  return isRepeated
    ? `O compartilhamento de ${player.name} já tinha sido aprovado, então nada foi entregue de novo.`
    : `Compartilhamento aprovado: ${player.name} recebeu 1 VIP de 24 horas.`;
}

export function getRejectedText({ player }: AdminShareClaim): string {
  return `Compartilhamento de ${player.name} recusado. O jogador pode enviar de novo.`;
}
