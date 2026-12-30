"use client";

import { useState, type ReactNode } from "react";

import {
  formatCount,
  getSeasonAbilities,
  getSeasonDatesText,
  getStatusText,
} from "@/components/admin/seasons/admin-seasons-view";
import { EditCupForm } from "@/components/admin/seasons/EditCupForm";
import { NewCupForm } from "@/components/admin/seasons/NewCupForm";
import { SeasonPreviewModal } from "@/components/admin/seasons/SeasonPreviewModal";
import {
  CupRulesList,
  DeletionPreviewContent,
  LeaguePreviewContent,
  RolloverPreviewContent,
} from "@/components/admin/seasons/SeasonPreviews";
import { StartSeasonForm } from "@/components/admin/seasons/StartSeasonForm";
import {
  loadActiveClubs,
  seasonsApi,
  type SeasonActionRequest,
} from "@/components/admin/seasons/useAdminSeasons";
import { Button } from "@/components/ui/Button";
import { ConfirmationModal } from "@/components/ui/ConfirmationModal";
import type { AdminSeason, SeasonCompetition, SeasonDeletion } from "@/lib/admin-seasons-api";
import type { SeasonAction } from "@/lib/admin-messages";

type OpenForm = { cupId: string; type: "editCup" } | { type: "newCup" } | { type: "start" };

type OpenModal =
  | { deletion: SeasonDeletion; name: string; seasonAction: SeasonAction; type: "deletion" }
  | { type: "cancelStart" }
  | { type: "league" }
  | { type: "rollover" };

const DELETION_ACTIONS = { cup: "deleteCup", league: "deleteLeague" } as const;

function SeasonButton({
  ariaLabel,
  children,
  isDisabled,
  onClick,
  variant = "secondary",
}: Readonly<{
  ariaLabel: string;
  children: ReactNode;
  isDisabled: boolean;
  onClick: () => void;
  variant?: "destructive" | "primary" | "secondary";
}>) {
  return (
    <Button
      aria-label={ariaLabel}
      className="rounded-full px-4 py-1.5 text-sm font-black"
      disabled={isDisabled}
      onClick={onClick}
      variant={variant}
    >
      {children}
    </Button>
  );
}

export function SeasonItem({
  isBusy,
  runAction,
  season,
}: Readonly<{
  isBusy: boolean;
  runAction: (request: SeasonActionRequest) => void;
  season: AdminSeason;
}>) {
  const [openForm, setOpenForm] = useState<OpenForm | null>(null);
  const [openModal, setOpenModal] = useState<OpenModal | null>(null);
  const { competitions, id, name, nextSeasonId, startsAt } = season;
  const abilities = getSeasonAbilities(season);
  // The other buttons wait, so that a form that is being filled in is not closed by them.
  const isLocked = isBusy || openForm !== null;

  function closeForm() {
    setOpenForm(null);
  }

  function handleConfirm(request: SeasonActionRequest) {
    setOpenModal(null);
    runAction(request);
  }

  return (
    <li className="space-y-3 rounded-[18px] border border-[var(--homepage-panel-divider)] bg-white p-3">
      <div>
        <p className="text-xs font-black uppercase tracking-[0.08em] text-[var(--homepage-highlight-label)]">
          {getStatusText(season.status)}
        </p>
        <h3 className="mt-1 font-black wrap-anywhere text-[var(--homepage-panel-text-strong)]">Temporada {name}</h3>
        <p className="text-sm font-semibold text-[var(--homepage-panel-text-muted)]">{getSeasonDatesText(season)}</p>
        {nextSeasonId === null ? null : (
          <p className="text-sm font-semibold text-[var(--homepage-panel-text-muted)]">
            A próxima temporada já foi criada.
          </p>
        )}
      </div>

      {competitions.length > 0 ? (
        <ul className="space-y-2">
          {competitions.map((competition) => (
            <CompetitionItem
              competition={competition}
              key={competition.id}
              onDelete={
                abilities.canDelete
                  ? () =>
                    setOpenModal({
                      deletion: { competitionId: competition.id, seasonId: id, type: competition.type },
                      name: competition.name,
                      seasonAction: DELETION_ACTIONS[competition.type],
                      type: "deletion",
                    })
                  : null
              }
              onEdit={
                abilities.canEditCups && competition.type === "cup"
                  ? () => setOpenForm({ cupId: competition.id, type: "editCup" })
                  : null
              }
              isDisabled={isLocked}
              seasonName={name}
            >
              {openForm?.type === "editCup" && openForm.cupId === competition.id && competition.cupRules ? (
                <EditCupForm
                  cup={competition}
                  cupRules={competition.cupRules}
                  isBusy={isBusy}
                  onClose={closeForm}
                  runAction={runAction}
                  seasonId={id}
                />
              ) : null}
            </CompetitionItem>
          ))}
        </ul>
      ) : (
        <p className="text-sm font-semibold text-[var(--homepage-panel-text)]">
          Ainda sem competições. Crie a liga, e as copas que quiser, antes de marcar o início.
        </p>
      )}

      {openForm?.type === "newCup" ? (
        <NewCupForm isBusy={isBusy} onClose={closeForm} runAction={runAction} season={season} />
      ) : null}
      {openForm?.type === "start" ? (
        <StartSeasonForm isBusy={isBusy} onClose={closeForm} runAction={runAction} season={season} />
      ) : null}

      <div className="flex flex-wrap gap-2 empty:hidden">
        {abilities.canCreateLeague ? (
          <SeasonButton
            ariaLabel={`Criar a liga da temporada ${name}`}
            isDisabled={isLocked}
            onClick={() => setOpenModal({ type: "league" })}
            variant="primary"
          >
            Criar liga
          </SeasonButton>
        ) : null}
        {abilities.canCreateCup ? (
          <SeasonButton
            ariaLabel={`Criar uma copa na temporada ${name}`}
            isDisabled={isLocked}
            onClick={() => setOpenForm({ type: "newCup" })}
          >
            Criar copa
          </SeasonButton>
        ) : null}
        {abilities.canStart ? (
          <SeasonButton
            ariaLabel={`${startsAt ? "Mudar" : "Marcar"} o início da temporada ${name}`}
            isDisabled={isLocked}
            onClick={() => setOpenForm({ type: "start" })}
            variant="primary"
          >
            {startsAt ? "Mudar início" : "Marcar início"}
          </SeasonButton>
        ) : null}
        {abilities.canCancelStart ? (
          <SeasonButton
            ariaLabel={`Cancelar o início da temporada ${name}`}
            isDisabled={isLocked}
            onClick={() => setOpenModal({ type: "cancelStart" })}
            variant="destructive"
          >
            Cancelar início
          </SeasonButton>
        ) : null}
        {abilities.canRollOver ? (
          <SeasonButton
            ariaLabel={`Criar a temporada seguinte à ${name}`}
            isDisabled={isLocked}
            onClick={() => setOpenModal({ type: "rollover" })}
          >
            Criar próxima temporada
          </SeasonButton>
        ) : null}
        {abilities.canDelete ? (
          <SeasonButton
            ariaLabel={`Apagar a temporada ${name}`}
            isDisabled={isLocked}
            onClick={() =>
              setOpenModal({
                deletion: { seasonId: id, type: "season" },
                name: `Temporada ${name}`,
                seasonAction: "deleteSeason",
                type: "deletion",
              })
            }
            variant="destructive"
          >
            Apagar temporada
          </SeasonButton>
        ) : null}
      </div>

      {abilities.canRollOver ? (
        <p className="text-sm font-semibold text-[var(--homepage-panel-text-muted)]">
          A próxima temporada é criada sozinha depois que esta termina e paga os prêmios. Use o botão só se isso não
          acontecer: a prévia diz o que falta.
        </p>
      ) : null}

      {openModal?.type === "league" ? (
        <SeasonPreviewModal
          confirmLabel="Criar liga"
          loadPreview={async (_skipRollover, signal) => {
            const [leaguePreview, clubs] = await Promise.all([
              seasonsApi.previewLeague(id, signal),
              loadActiveClubs(signal),
            ]);

            return { clubNames: new Map(clubs.map((club) => [club.id, club.name])), leaguePreview };
          }}
          onCancel={() => setOpenModal(null)}
          onConfirm={({ leaguePreview }) =>
            handleConfirm({
              action: async () => {
                await seasonsApi.createLeague(id, leaguePreview);

                return `Liga da temporada ${name} criada.`;
              },
              seasonAction: "createLeague",
            })
          }
          seasonAction="createLeague"
          title={`Criar liga na temporada ${name}`}
        >
          {(preview) => <LeaguePreviewContent {...preview} />}
        </SeasonPreviewModal>
      ) : null}

      {openModal?.type === "rollover" ? (
        <SeasonPreviewModal
          confirmLabel="Criar próxima temporada"
          loadPreview={(_skipRollover, signal) => seasonsApi.previewRollover(id, signal)}
          onCancel={() => setOpenModal(null)}
          onConfirm={({ seasonName }) =>
            handleConfirm({
              action: async () => {
                await seasonsApi.rolloverSeason(id);

                return `Temporada ${seasonName} criada.`;
              },
              seasonAction: "rolloverSeason",
            })
          }
          seasonAction="rolloverSeason"
          title={`Virar a temporada ${name}`}
        >
          {(rolloverPreview) => <RolloverPreviewContent rolloverPreview={rolloverPreview} season={season} />}
        </SeasonPreviewModal>
      ) : null}

      {openModal?.type === "deletion" ? (
        <SeasonPreviewModal
          confirmLabel="Apagar"
          loadPreview={(_skipRollover, signal) => seasonsApi.previewDeletion(openModal.deletion, signal)}
          onCancel={() => setOpenModal(null)}
          onConfirm={() =>
            handleConfirm({
              action: async () => {
                await seasonsApi.deleteDraft(openModal.deletion);

                return `Apagado: ${openModal.name}.`;
              },
              seasonAction: openModal.seasonAction,
            })
          }
          seasonAction={openModal.seasonAction}
          title={`Apagar: ${openModal.name}`}
        >
          {(deletedCompetitions) => (
            <DeletionPreviewContent
              deletedCompetitions={deletedCompetitions}
              seasonName={openModal.deletion.type === "season" ? name : null}
            />
          )}
        </SeasonPreviewModal>
      ) : null}

      <ConfirmationModal
        cancelLabel="Voltar"
        confirmLabel="Cancelar início"
        message={`Cancelar o início da temporada ${name}? Todas as rodadas ficam sem data, e ela volta a ser um rascunho com as mesmas competições. Depois dá para marcar outro início.`}
        onCancel={() => setOpenModal(null)}
        onConfirm={() =>
          handleConfirm({
            action: async () => {
              await seasonsApi.cancelSeasonStart(id);

              return `Início da temporada ${name} cancelado.`;
            },
            seasonAction: "cancelSeasonStart",
          })
        }
        open={openModal?.type === "cancelStart"}
      />
    </li>
  );
}

function CompetitionItem({
  children,
  competition: { cupRules, finishedMatches, name, status, totalMatches, type },
  isDisabled,
  onDelete,
  onEdit,
  seasonName,
}: Readonly<{
  /** The form that edits it, when it is open. */
  children: ReactNode;
  competition: SeasonCompetition;
  isDisabled: boolean;
  /** `null` when it cannot be deleted now. */
  onDelete: (() => void) | null;
  /** `null` when it has no rules that can be edited now. */
  onEdit: (() => void) | null;
  seasonName: string;
}>) {
  return (
    <li className="space-y-2 rounded-[14px] border border-[var(--homepage-panel-divider)] bg-[var(--homepage-panel-surface-subtle)] p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-black wrap-anywhere text-[var(--homepage-panel-text-strong)]">{name}</p>
          <p className="text-xs font-bold text-[var(--homepage-panel-text-muted)]">
            {type === "league" ? "Liga" : "Copa"} · {getStatusText(status)} ·{" "}
            {status === "draft"
              ? formatCount(totalMatches, "partida", "partidas")
              : `${finishedMatches.toLocaleString("pt-BR")} de ${formatCount(totalMatches, "partida terminada", "partidas terminadas")}`}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {onEdit ? (
            <SeasonButton
              ariaLabel={`Editar as regras da copa ${name} da temporada ${seasonName}`}
              isDisabled={isDisabled}
              onClick={onEdit}
            >
              Editar regras
            </SeasonButton>
          ) : null}
          {onDelete ? (
            <SeasonButton
              ariaLabel={`Apagar ${name} da temporada ${seasonName}`}
              isDisabled={isDisabled}
              onClick={onDelete}
              variant="destructive"
            >
              Apagar
            </SeasonButton>
          ) : null}
        </div>
      </div>
      {children ?? (cupRules ? <CupRulesList cupRules={cupRules} /> : null)}
    </li>
  );
}
