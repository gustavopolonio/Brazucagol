import type {
  AssignableClubRole,
  ClubItemTransfer,
  ClubPurchase,
  ClubSentProposal,
  ClubViewer,
} from "@/lib/club-management-api";
import type { ClubCupSquad } from "@/lib/clubs-api";
import type { CupRound } from "@/lib/competitions-api";
import type { ClubPlayer } from "@/lib/transfer-api";

import { canSeeClubItems, isClubLeader, ROLES_BY_IMPORTANCE } from "../club-view.ts";

export type ClubRolesData = { members: ClubPlayer[]; viewer: ClubViewer };

export type CupSquadData = {
  /** The players of the club that can be chosen. */
  candidates: ClubPlayer[];
  cupId: string;
  /** The server refuses a new squad while the club plays a match of this cup. */
  isLocked: boolean;
  squad: ClubCupSquad;
};

/** Something that left the coffer of the club. */
export type ClubMovement = {
  /** `null` when nothing was paid. */
  costText: string | null;
  date: Date;
  description: string;
  id: string;
  /** `null` in a purchase. */
  reason: string | null;
  title: string;
};

const PROPOSAL_STATUS_TEXTS: Record<ClubSentProposal["status"], string> = {
  accepted: "Aceita",
  cancelled: "Cancelada",
  denied: "Recusada",
  expired: "Prazo encerrado",
  pending: "Aguardando resposta",
};

/** The roles that a player with this role can give, and also take away. The same as in the backend. */
export function getManageableRoles(viewerRole: string | null): AssignableClubRole[] {
  switch (viewerRole) {
  case "president":
    return ["vice_president", "director", "captain"];

  case "vice_president":
    return ["director", "captain"];

  default:
    return [];
  }
}

export function canManageRole(viewerRole: string | null, memberRole: string): boolean {
  return getManageableRoles(viewerRole).some((manageableRole) => manageableRole === memberRole);
}

/** The directors manage the items of the club, but not its VIPs. */
export function canManageItem(viewerRole: string | null, itemType: string): boolean {
  return itemType === "vip" ? isClubLeader(viewerRole) : canSeeClubItems(viewerRole);
}

export function sortMembersByName<Member extends { name: string }>(members: Member[]): Member[] {
  return members.toSorted((firstMember, secondMember) => firstMember.name.localeCompare(secondMember.name, "pt-BR"));
}

/** From the president to the captains. */
export function getMembersWithRole(members: ClubPlayer[]): ClubPlayer[] {
  return ROLES_BY_IMPORTANCE.filter((role) => role !== "player").flatMap((role) =>
    members.filter((member) => member.role === role),
  );
}

/** `null` when the text is not a whole number from 1 to `maxQuantity`. */
export function parseQuantity(text: string, maxQuantity: number): number | null {
  const quantity = /^\d+$/.test(text) ? Number(text) : 0;

  return quantity >= 1 && quantity <= maxQuantity ? quantity : null;
}

function formatPrice({ paymentMethod, quantity, unitPrice }: ClubPurchase): string {
  const totalPrice = unitPrice * quantity;

  return paymentMethod === "coins"
    ? `${totalPrice.toLocaleString("pt-BR")} moedas`
    : (totalPrice / 100).toLocaleString("pt-BR", { currency: "BRL", style: "currency" });
}

/** From the newest to the oldest. */
export function toClubMovements(itemTransfers: ClubItemTransfer[], purchases: ClubPurchase[]): ClubMovement[] {
  return [
    ...itemTransfers.map(({ createdAt, id, name, playerName, quantity, reason }) => ({
      costText: null,
      date: new Date(createdAt),
      description: `${name} x${quantity.toLocaleString("pt-BR")}`,
      id,
      reason,
      title: `Para ${playerName}`,
    })),
    ...purchases.map((purchase) => ({
      costText: formatPrice(purchase),
      date: new Date(purchase.purchasedAt),
      description: `${purchase.name} x${purchase.quantity.toLocaleString("pt-BR")}`,
      id: purchase.id,
      reason: null,
      title: "Compra do clube",
    })),
  ].sort((firstMovement, secondMovement) => secondMovement.date.getTime() - firstMovement.date.getTime());
}

export function getProposalStatusText({ expiresAt, status }: ClubSentProposal, currentDate: Date): string {
  const isOver = status === "pending" && new Date(expiresAt) <= currentDate;

  return PROPOSAL_STATUS_TEXTS[isOver ? "expired" : status];
}

export function isClubPlaying(rounds: CupRound[], clubId: string): boolean {
  return rounds
    .flatMap(({ matches }) => matches)
    .some(
      ({ away, home, status }) =>
        status === "in_progress" && (away.club?.id === clubId || home.club?.id === clubId),
    );
}
