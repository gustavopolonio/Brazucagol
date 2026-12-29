"use client";

import { useState } from "react";

import { ClubSection } from "@/components/clubs/ClubSection";
import {
  canManageRole,
  getManageableRoles,
  getMembersWithRole,
  type ClubRolesData,
} from "@/components/clubs/management/management-view";
import { RuleList } from "@/components/clubs/management/RuleList";
import {
  useClubRoles,
  type GetTabAction,
  type ManagementAction,
} from "@/components/clubs/management/useClubManagement";
import { useConfirmation } from "@/components/clubs/management/useConfirmation";
import { CLUB_ROLE_LABELS } from "@/components/switch-club/switch-club-view";
import { Button } from "@/components/ui/Button";
import { InfoBox } from "@/components/ui/InfoBox";
import { Select } from "@/components/ui/Select";
import { ServerDataContent } from "@/components/ui/ServerDataContent";
import { clubManagementApi } from "@/lib/club-management-api";
import { CLUB_ROLE_LIMITS, PRESIDENCY_INACTIVITY_ROUND_DAYS } from "@/lib/club-management-messages";

type RolesSectionProps = Readonly<{
  clubId: string;
  data: ClubRolesData;
  managementAction: ManagementAction;
}>;

/** The own role, the presidency and, for the president and the vice-president, the roles of the other members. */
export function ClubRolesTab({ clubId, getTabAction }: Readonly<{ clubId: string; getTabAction: GetTabAction }>) {
  const { content, refresh, reload } = useClubRoles(clubId);
  const managementAction = getTabAction(refresh);

  return (
    <div className="space-y-4">
      <ServerDataContent content={content} onReload={reload}>
        {(data) => {
          const sectionProps = { clubId, data, managementAction };

          return data.viewer.role === null ? (
            <InfoBox>Você não joga mais neste clube.</InfoBox>
          ) : (
            <>
              <PresidencySection {...sectionProps} />
              {data.viewer.role !== "president" && data.viewer.role !== "player" ? (
                <OwnRoleSection {...sectionProps} />
              ) : null}
              {getManageableRoles(data.viewer.role).length > 0 ? <MemberRolesSection {...sectionProps} /> : null}
            </>
          );
        }}
      </ServerDataContent>
    </div>
  );
}

function PresidencySection({ clubId, data: { members, viewer }, managementAction }: RolesSectionProps) {
  const { isBusy, runAction } = managementAction;
  const { askConfirmation, confirmationModal } = useConfirmation();
  const president = members.find(({ role }) => role === "president");

  if (viewer.role === "president") {
    return (
      <ClubSection title="Presidência">
        <RuleList
          rules={[
            "Você é o presidente do clube.",
            "Se você deixar a presidência, qualquer jogador do clube que cumpra as condições pode assumir.",
            `O presidente que passa ${PRESIDENCY_INACTIVITY_ROUND_DAYS} dias com rodada sem bater um pênalti perde o cargo.`,
          ]}
        />
        <Button
          className="rounded-full px-5 py-3 text-sm font-black"
          disabled={isBusy}
          onClick={() =>
            askConfirmation({
              confirmLabel: "Deixar a presidência",
              consequence: "Você passa a ser um jogador comum do clube, e outro jogador pode assumir na mesma hora.",
              message: "Tem certeza que deseja deixar a presidência?",
              onConfirm: () =>
                runAction({
                  action: "resignPresidency",
                  send: () => clubManagementApi.resignPresidency(clubId),
                  successText: "Você deixou a presidência do clube.",
                }),
            })
          }
          variant="destructive"
        >
          Deixar a presidência
        </Button>
        {confirmationModal}
      </ClubSection>
    );
  }

  return (
    <ClubSection title="Presidência">
      <p className="mb-2 font-black wrap-anywhere text-[var(--homepage-panel-text-strong)]">
        {president ? `O presidente é ${president.name}.` : "O clube está sem presidente."}
      </p>
      <p className="mb-2 text-sm font-semibold text-[var(--homepage-panel-text)]">Para assumir a presidência:</p>
      <RuleList
        rules={[
          "O clube precisa estar sem presidente.",
          `Você precisa de um VIP ativo (agora você ${viewer.isVipActive ? "tem" : "não tem"}).`,
          `Você não pode ter uma transferência marcada (agora você ${viewer.hasScheduledTransfer ? "tem" : "não tem"}).`,
          `Você não pode ter passado ${PRESIDENCY_INACTIVITY_ROUND_DAYS} dias com rodada sem bater um pênalti.`,
        ]}
      />
      <Button
        className="rounded-full px-5 py-3 text-sm font-black"
        disabled={isBusy || president !== undefined}
        onClick={() =>
          askConfirmation({
            confirmLabel: "Assumir a presidência",
            consequence:
              viewer.role === "player"
                ? undefined
                : `A presidência fica no lugar do seu cargo de ${CLUB_ROLE_LABELS[viewer.role ?? "player"].toLowerCase()}.`,
            message: "Tem certeza que deseja assumir a presidência do clube?",
            onConfirm: () =>
              runAction({
                action: "claimPresidency",
                send: () => clubManagementApi.claimPresidency(clubId),
                successText: "Você agora é o presidente do clube!",
              }),
          })
        }
        variant="primary"
      >
        Assumir a presidência
      </Button>
      {confirmationModal}
    </ClubSection>
  );
}

function OwnRoleSection({ clubId, data: { viewer }, managementAction }: RolesSectionProps) {
  const { isBusy, runAction } = managementAction;
  const { askConfirmation, confirmationModal } = useConfirmation();
  const roleLabel = CLUB_ROLE_LABELS[viewer.role ?? "player"].toLowerCase();

  return (
    <ClubSection title="Seu cargo">
      <p className="mb-4 text-sm font-semibold text-[var(--homepage-panel-text)]">
        Você é {roleLabel} do clube. Se deixar o cargo, só o presidente
        {viewer.role === "vice_president" ? " " : " ou o vice-presidente "}
        pode dar outro a você.
      </p>
      <Button
        className="rounded-full px-5 py-3 text-sm font-black"
        disabled={isBusy}
        onClick={() =>
          askConfirmation({
            confirmLabel: "Deixar o cargo",
            message: `Tem certeza que deseja deixar o cargo de ${roleLabel}?`,
            onConfirm: () =>
              runAction({
                action: "removeOwnRole",
                send: () => clubManagementApi.removeOwnRole(clubId),
                successText: `Você deixou o cargo de ${roleLabel}.`,
              }),
          })
        }
        variant="destructive"
      >
        Deixar o cargo
      </Button>
      {confirmationModal}
    </ClubSection>
  );
}

function MemberRolesSection({ clubId, data: { members, viewer }, managementAction }: RolesSectionProps) {
  const { isBusy, runAction, runningActionId } = managementAction;
  const { askConfirmation, confirmationModal } = useConfirmation();
  const [targetPlayerId, setTargetPlayerId] = useState("");
  const [roleToAssign, setRoleToAssign] = useState("");
  const manageableRoles = getManageableRoles(viewer.role);
  const candidates = members.filter(({ id, role }) => id !== viewer.id && role !== "president");
  // Chosen again from the current members and roles, because an action may have changed them.
  const targetPlayer = candidates.find(({ id }) => id === targetPlayerId);
  const newRole = manageableRoles.find((role) => role === roleToAssign && role !== targetPlayer?.role);

  function handleAssign() {
    if (!targetPlayer || !newRole) {
      return;
    }

    const newRoleLabel = CLUB_ROLE_LABELS[newRole].toLowerCase();

    askConfirmation({
      confirmLabel: "Dar o cargo",
      consequence:
        targetPlayer.role === "player"
          ? undefined
          : `O novo cargo fica no lugar do atual, de ${CLUB_ROLE_LABELS[targetPlayer.role].toLowerCase()}.`,
      message: `Tem certeza que deseja dar o cargo de ${newRoleLabel} para ${targetPlayer.name}?`,
      onConfirm: () =>
        runAction({
          action: "assignRole",
          onSuccess: () => {
            setTargetPlayerId("");
            setRoleToAssign("");
          },
          send: () => clubManagementApi.assignRole(clubId, targetPlayer.id, newRole),
          successText: `${targetPlayer.name} agora é ${newRoleLabel} do clube.`,
        }),
    });
  }

  return (
    <>
      <ClubSection title="Dar um cargo">
        <RuleList
          rules={[
            `O clube pode ter ${CLUB_ROLE_LIMITS.vice_president} vice-presidente, ${CLUB_ROLE_LIMITS.director} diretores e ${CLUB_ROLE_LIMITS.captain} capitães.`,
            "O vice-presidente só dá e tira os cargos de diretor e de capitão.",
          ]}
        />
        <div className="space-y-3">
          <Select
            aria-label="Jogador que recebe o cargo"
            disabled={isBusy}
            onValueChange={setTargetPlayerId}
            options={candidates.map(({ id, name, role }) => ({
              description: CLUB_ROLE_LABELS[role],
              label: name,
              value: id,
            }))}
            placeholder={candidates.length > 0 ? "Escolha o jogador" : "O clube não tem outros jogadores"}
            value={targetPlayerId}
          />
          <Select
            aria-label="Cargo"
            disabled={isBusy}
            onValueChange={setRoleToAssign}
            options={manageableRoles.map((role) => ({
              disabled: role === targetPlayer?.role,
              label: CLUB_ROLE_LABELS[role],
              value: role,
            }))}
            placeholder="Escolha o cargo"
            value={newRole ?? ""}
          />
          <Button
            className="rounded-full px-5 py-3 text-sm font-black"
            disabled={isBusy || !targetPlayer || !newRole}
            onClick={handleAssign}
            variant="primary"
          >
            {runningActionId === "assignRole" ? "Enviando..." : "Dar o cargo"}
          </Button>
        </div>
      </ClubSection>

      <ClubSection title="Quem tem cargo">
        <ul className="space-y-2">
          {getMembersWithRole(members).map((member) => {
            const roleLabel = CLUB_ROLE_LABELS[member.role];

            return (
              <li
                className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-[var(--homepage-panel-divider)] bg-white px-3 py-2"
                key={member.id}
              >
                <span className="min-w-0">
                  <span className="block font-black wrap-anywhere text-[var(--homepage-panel-text-strong)]">
                    {member.name}
                  </span>
                  <span className="text-sm font-bold text-[var(--homepage-panel-text-muted)]">{roleLabel}</span>
                </span>
                {member.id !== viewer.id && canManageRole(viewer.role, member.role) ? (
                  <Button
                    aria-label={`Tirar o cargo de ${member.name}`}
                    className="rounded-full px-4 py-2 text-sm font-black"
                    disabled={isBusy}
                    onClick={() =>
                      askConfirmation({
                        confirmLabel: "Tirar o cargo",
                        message: `Tem certeza que deseja tirar o cargo de ${roleLabel.toLowerCase()} de ${member.name}?`,
                        onConfirm: () =>
                          runAction({
                            action: "removeRole",
                            send: () => clubManagementApi.removeRole(clubId, member.id),
                            successText: `${member.name} não é mais ${roleLabel.toLowerCase()} do clube.`,
                          }),
                      })
                    }
                    variant="destructive"
                  >
                    Tirar cargo
                  </Button>
                ) : null}
              </li>
            );
          })}
        </ul>
      </ClubSection>
      {confirmationModal}
    </>
  );
}
