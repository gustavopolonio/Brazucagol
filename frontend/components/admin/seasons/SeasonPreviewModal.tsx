"use client";

import type { ReactNode } from "react";

import { useSeasonPreview, type LoadSeasonPreview } from "@/components/admin/seasons/useAdminSeasons";
import { Button } from "@/components/ui/Button";
import { InfoBox } from "@/components/ui/InfoBox";
import { Modal } from "@/components/ui/Modal";
import { ServerFailure } from "@/components/ui/ServerDataContent";
import type { SeasonAction } from "@/lib/admin-messages";

/**
 * Shows what an action would do, as the server calculated it without saving, and only then lets the admin confirm.
 * Render it only while it is open, so that the preview is always a new one.
 */
export function SeasonPreviewModal<Preview>({
  children,
  confirmLabel,
  loadPreview,
  onCancel,
  onConfirm,
  seasonAction,
  title,
}: Readonly<{
  children: (preview: Preview) => ReactNode;
  confirmLabel: string;
  loadPreview: LoadSeasonPreview<Preview>;
  onCancel: () => void;
  onConfirm: (preview: Preview, skipRollover: boolean) => void;
  seasonAction: SeasonAction;
  title: string;
}>) {
  const { load, skipRollover, state } = useSeasonPreview(loadPreview, seasonAction);

  return (
    <Modal className="w-full max-w-2xl overflow-hidden" onClose={onCancel} open title={title}>
      <div className="space-y-5 text-base font-semibold text-[var(--homepage-panel-text)]">
        {state.status === "loading" ? (
          <p className="p-4 text-center font-bold" role="status">
            Carregando a prévia...
          </p>
        ) : null}

        {state.status === "failed" && state.isRolloverBlocked ? (
          <div role="alert">
            <InfoBox>{state.message}</InfoBox>
          </div>
        ) : null}

        {state.status === "failed" && !state.isRolloverBlocked ? (
          <ServerFailure message={state.message} onReload={() => load(skipRollover)} />
        ) : null}

        {state.status === "ready" ? (
          <>
            <p className="font-black text-[var(--homepage-panel-text-strong)]">Prévia: nada foi salvo ainda.</p>
            {skipRollover ? (
              <InfoBox>Você escolheu continuar sem os acessos e rebaixamentos entre esta temporada e a outra.</InfoBox>
            ) : null}
            {children(state.preview)}
          </>
        ) : null}

        <div className="flex flex-wrap justify-end gap-3">
          <Button className="rounded-full px-5 py-3 text-sm font-black" onClick={onCancel} variant="secondary">
            Voltar
          </Button>
          {state.status === "failed" && state.isRolloverBlocked ? (
            <Button className="rounded-full px-5 py-3 text-sm font-black" onClick={() => load(true)} variant="destructive">
              Continuar mesmo assim
            </Button>
          ) : null}
          {state.status === "ready" ? (
            <Button
              className="rounded-full px-5 py-3 text-sm font-black"
              onClick={() => onConfirm(state.preview, skipRollover)}
              variant="primary"
            >
              {confirmLabel}
            </Button>
          ) : null}
        </div>
      </div>
    </Modal>
  );
}
