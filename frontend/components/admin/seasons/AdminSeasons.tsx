"use client";

import { Plus } from "lucide-react";
import { useState, type FormEvent } from "react";

import { AdminField } from "@/components/admin/AdminField";
import { AdminSection } from "@/components/admin/AdminSection";
import { getSeasonNameError } from "@/components/admin/seasons/admin-seasons-view";
import { SeasonFormActions } from "@/components/admin/seasons/SeasonFormActions";
import { SeasonItem } from "@/components/admin/seasons/SeasonItem";
import {
  seasonsApi,
  useAdminSeasons,
  type SeasonActionRequest,
} from "@/components/admin/seasons/useAdminSeasons";
import { ActionFeedbackBox } from "@/components/ui/ActionFeedbackBox";
import { Button } from "@/components/ui/Button";
import { ConfirmationModal } from "@/components/ui/ConfirmationModal";
import { Input } from "@/components/ui/Input";
import { ServerFailure } from "@/components/ui/ServerDataContent";
import { ServerListContent } from "@/components/ui/ServerListContent";
import { ROLLOVER_BLOCK_TEXT } from "@/lib/admin-season-messages";

export function AdminSeasons() {
  const {
    feedback,
    isBusy,
    listState: { hasMore, isLoadingMore, isOutdated, list, refresh, reload, showMore },
    runAction,
  } = useAdminSeasons();
  const [isCreating, setIsCreating] = useState(false);

  return (
    <AdminSection
      headerAction={
        isCreating ? null : (
          <Button
            className="gap-2 rounded-full px-5 py-2.5 text-sm font-black"
            disabled={isBusy}
            onClick={() => setIsCreating(true)}
            variant="primary"
          >
            <Plus className="h-4 w-4" strokeWidth={3} />
            Nova temporada
          </Button>
        )
      }
      title="Temporadas"
    >
      <div className="space-y-4">
        {feedback ? <ActionFeedbackBox feedback={feedback} /> : null}

        {isCreating ? (
          <NewSeasonForm isBusy={isBusy} onClose={() => setIsCreating(false)} runAction={runAction} />
        ) : null}

        <ServerListContent emptyMessage="Nenhuma temporada criada ainda." list={list} onReload={reload}>
          {(seasons) => (
            <ul className="space-y-3">
              {seasons.map((season) => (
                <SeasonItem isBusy={isBusy} key={season.id} runAction={runAction} season={season} />
              ))}
            </ul>
          )}
        </ServerListContent>

        {isOutdated ? (
          <ServerFailure message="Não foi possível atualizar as temporadas." onReload={() => void refresh()} />
        ) : hasMore ? (
          <div className="flex justify-center">
            <Button
              className="rounded-full px-6 py-3 text-sm font-black"
              disabled={isBusy || isLoadingMore}
              onClick={showMore}
              variant="secondary"
            >
              {isLoadingMore ? "Carregando..." : "Ver temporadas mais antigas"}
            </Button>
          </div>
        ) : null}
      </div>
    </AdminSection>
  );
}

function NewSeasonForm({
  isBusy,
  onClose,
  runAction,
}: Readonly<{
  isBusy: boolean;
  onClose: () => void;
  runAction: (request: SeasonActionRequest) => void;
}>) {
  const [name, setName] = useState("");
  const [error, setError] = useState<string>();
  const [isRolloverBlocked, setIsRolloverBlocked] = useState(false);

  function createSeason(skipRollover: boolean) {
    const seasonName = name.trim();

    setIsRolloverBlocked(false);
    runAction({
      action: async () => {
        await seasonsApi.createSeason(seasonName, skipRollover);

        return `Temporada ${seasonName} criada. Agora crie a liga e as copas, e depois marque o início.`;
      },
      onDone: onClose,
      onRolloverBlocked: () => setIsRolloverBlocked(true),
      seasonAction: "createSeason",
    });
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nameError = getSeasonNameError(name);
    setError(nameError);

    if (!nameError) {
      createSeason(false);
    }
  }

  return (
    <form
      className="space-y-4 rounded-[18px] border border-[var(--homepage-panel-divider)] bg-white p-3"
      noValidate
      onSubmit={handleSubmit}
    >
      <AdminField
        error={error}
        hint="Dois anos seguidos. A temporada é criada vazia e sem datas, e pode ser apagada."
        label="Nome da nova temporada"
      >
        {(inputProps) => (
          <Input
            {...inputProps}
            autoComplete="off"
            maxLength={9}
            onChange={(event) => {
              setName(event.target.value);
              setError(undefined);
            }}
            placeholder="2026/2027"
            type="text"
            value={name}
          />
        )}
      </AdminField>
      <SeasonFormActions isBusy={isBusy} onCancel={onClose} submitLabel="Criar temporada" />

      <ConfirmationModal
        confirmLabel="Criar mesmo assim"
        message={`A temporada ${name.trim()} ainda não foi criada. ${ROLLOVER_BLOCK_TEXT}`}
        onCancel={() => setIsRolloverBlocked(false)}
        onConfirm={() => createSeason(true)}
        open={isRolloverBlocked}
      />
    </form>
  );
}
