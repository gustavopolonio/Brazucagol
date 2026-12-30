"use client";

import { useState, type FormEvent } from "react";

import { AdminField } from "@/components/admin/AdminField";
import { formatRoundDate, parseStartDateInput, toDateInput } from "@/components/admin/seasons/admin-seasons-view";
import { SeasonFormActions } from "@/components/admin/seasons/SeasonFormActions";
import { SeasonPreviewModal } from "@/components/admin/seasons/SeasonPreviewModal";
import { StartPreviewContent } from "@/components/admin/seasons/SeasonPreviews";
import { seasonsApi, type SeasonActionRequest } from "@/components/admin/seasons/useAdminSeasons";
import { Input } from "@/components/ui/Input";
import type { AdminSeason } from "@/lib/admin-seasons-api";

/** Marks the first round of a season, or changes its day while it did not start. */
export function StartSeasonForm({
  isBusy,
  onClose,
  runAction,
  season,
}: Readonly<{
  isBusy: boolean;
  onClose: () => void;
  runAction: (request: SeasonActionRequest) => void;
  season: AdminSeason;
}>) {
  const [today] = useState(() => toDateInput(new Date()));
  const [startDay, setStartDay] = useState(() => (season.startsAt ? toDateInput(new Date(season.startsAt)) : ""));
  const [error, setError] = useState<string>();
  /** The first round of the open preview. */
  const [previewedDate, setPreviewedDate] = useState<Date | null>(null);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const startsAt = parseStartDateInput(startDay);

    if (!startsAt || startsAt.getTime() <= Date.now()) {
      setError("Escolha um dia em que as 19:00 (Brasília) ainda não passaram.");
      return;
    }

    setPreviewedDate(startsAt);
  }

  function handleConfirm(startsAt: Date, skipRollover: boolean) {
    setPreviewedDate(null);
    runAction({
      action: async () => {
        await seasonsApi.startSeason(season.id, { skipRollover, startsAt });

        return `Temporada ${season.name} marcada. Primeira rodada: ${formatRoundDate(startsAt.toISOString())}.`;
      },
      onDone: onClose,
      seasonAction: "startSeason",
    });
  }

  return (
    <form className="space-y-4" noValidate onSubmit={handleSubmit}>
      <AdminField
        error={error}
        hint="Uma rodada por dia, sempre das 19:00 (Brasília) até as 19:00 do dia seguinte."
        label="Dia da primeira rodada"
      >
        {(inputProps) => (
          <Input
            {...inputProps}
            min={today}
            onChange={(event) => {
              setStartDay(event.target.value);
              setError(undefined);
            }}
            type="date"
            value={startDay}
          />
        )}
      </AdminField>
      <SeasonFormActions isBusy={isBusy} onCancel={onClose} submitLabel="Ver prévia" />

      {previewedDate ? (
        <SeasonPreviewModal
          confirmLabel="Marcar início"
          loadPreview={(skipRollover, signal) =>
            seasonsApi.previewStart(season.id, { skipRollover, startsAt: previewedDate }, signal)
          }
          onCancel={() => setPreviewedDate(null)}
          onConfirm={(_startPreview, skipRollover) => handleConfirm(previewedDate, skipRollover)}
          seasonAction="startSeason"
          title={`Marcar início da temporada ${season.name}`}
        >
          {(startPreview) => <StartPreviewContent startPreview={startPreview} />}
        </SeasonPreviewModal>
      ) : null}
    </form>
  );
}
