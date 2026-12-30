"use client";

import { useState, type FormEvent } from "react";

import { AdminField } from "@/components/admin/AdminField";
import {
  formatCount,
  getCupKinds,
  getNewCupFormErrors,
  isRepeatedByDefault,
  MAX_CUP_NAME_LENGTH,
  OTHER_CUP,
  toNewCup,
  toNewCupFormValues,
  type NewCupFormErrors,
  type NewCupFormValues,
} from "@/components/admin/seasons/admin-seasons-view";
import { CheckboxField, PrizeFields, RepeatField, SquadRuleField } from "@/components/admin/seasons/CupRulesFields";
import { SeasonFormActions } from "@/components/admin/seasons/SeasonFormActions";
import { SeasonPreviewModal } from "@/components/admin/seasons/SeasonPreviewModal";
import { CupPreviewContent } from "@/components/admin/seasons/SeasonPreviews";
import {
  loadActiveClubs,
  seasonsApi,
  type SeasonActionRequest,
} from "@/components/admin/seasons/useAdminSeasons";
import { useServerList } from "@/components/session/useServerList";
import { Input } from "@/components/ui/Input";
import { RadioPill } from "@/components/ui/RadioPill";
import { ServerListContent } from "@/components/ui/ServerListContent";
import type { AdminSeason, CupPreview, NewCup } from "@/lib/admin-seasons-api";

/**
 * The API does not take `repeatInNextSeason` when it creates a cup, so another choice than its default is a second
 * request. Returns what to say to the admin.
 */
export async function createCup(
  api: Pick<typeof seasonsApi, "createCup" | "editCupRules">,
  seasonId: string,
  cup: NewCup,
  repeatChange: boolean | null,
): Promise<string> {
  const cupId = await api.createCup(seasonId, cup);

  if (repeatChange === null) {
    return `Copa criada: ${cup.name}.`;
  }

  try {
    if (cupId === null) {
      throw new Error("The API answered without the id of the cup");
    }

    await api.editCupRules(seasonId, cupId, { repeatInNextSeason: repeatChange });

    return `Copa criada: ${cup.name}.`;
  } catch {
    // The cup exists: an error would make the admin create it again.
    return `Copa criada: ${cup.name}. Mas não foi possível salvar que ela ${repeatChange ? "repete" : "não repete"} na próxima temporada. Confira na lista e use "Editar regras".`;
  }
}

export function NewCupForm({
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
  const [cupKinds] = useState(() => getCupKinds(season.competitions));
  const [values, setValues] = useState<NewCupFormValues>(() => toNewCupFormValues(cupKinds[0]));
  const [errors, setErrors] = useState<NewCupFormErrors>({});
  /** The cup of the open preview. */
  const [previewedCup, setPreviewedCup] = useState<NewCup | null>(null);

  function changeValues(changedValues: Partial<NewCupFormValues>) {
    setValues((currentValues) => ({ ...currentValues, ...changedValues }));
    setErrors((currentErrors) =>
      Object.fromEntries(Object.entries(currentErrors).filter(([field]) => !(field in changedValues))),
    );
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const currentErrors = getNewCupFormErrors(values, season.competitions);
    setErrors(currentErrors);

    if (Object.keys(currentErrors).length === 0) {
      setPreviewedCup(toNewCup(values));
    }
  }

  function handleConfirm(newCup: NewCup, cupPreview: CupPreview) {
    setPreviewedCup(null);
    runAction({
      action: () =>
        createCup(
          seasonsApi,
          season.id,
          { ...newCup, clubIds: cupPreview.clubIds },
          values.repeatInNextSeason === cupPreview.repeatInNextSeason ? null : values.repeatInNextSeason,
        ),
      onDone: onClose,
      seasonAction: "createCup",
    });
  }

  return (
    <form className="space-y-4" noValidate onSubmit={handleSubmit}>
      <h4 className="font-black text-[var(--homepage-panel-text-strong)]">Nova copa</h4>

      <fieldset className="flex flex-wrap gap-2 text-sm text-[var(--homepage-panel-text)]">
        <legend className="mb-1.5 text-sm font-black text-[var(--homepage-panel-text-strong)]">Qual copa</legend>
        {cupKinds.map((kind) => (
          <RadioPill
            checked={values.kind === kind}
            className="focus-within:ring-2 focus-within:ring-[var(--ring)]"
            key={kind}
            name={`cup-kind-${season.id}`}
            onChange={() => changeValues({ kind, repeatInNextSeason: isRepeatedByDefault(kind) })}
          >
            {kind === OTHER_CUP ? "Outra copa" : kind}
          </RadioPill>
        ))}
      </fieldset>

      {values.kind === OTHER_CUP ? (
        <>
          <AdminField error={errors.name} label="Nome da copa">
            {(inputProps) => (
              <Input
                {...inputProps}
                autoComplete="off"
                maxLength={MAX_CUP_NAME_LENGTH}
                onChange={(event) => changeValues({ name: event.target.value })}
                type="text"
                value={values.name}
              />
            )}
          </AdminField>
          <PrizeFields error={errors.prizes} onChange={(prizes) => changeValues({ prizes })} prizes={values.prizes} />
          <SquadRuleField onChange={changeValues} usesSquads={values.usesSquads} />
        </>
      ) : (
        <p className="text-sm font-semibold text-[var(--homepage-panel-text-muted)]">
          Esta copa é criada com os prêmios e a escalação padrão dela, que aparecem na prévia. Depois de criada, use
          &quot;Editar regras&quot; para mudar.
        </p>
      )}

      <RepeatField onChange={changeValues} repeatInNextSeason={values.repeatInNextSeason} />

      <fieldset className="space-y-3">
        <legend className="mb-1.5 text-sm font-black text-[var(--homepage-panel-text-strong)]">Clubes</legend>
        <div className="flex flex-wrap gap-2 text-sm text-[var(--homepage-panel-text)]">
          {[false, true].map((isChoosingClubs) => (
            <RadioPill
              checked={values.isChoosingClubs === isChoosingClubs}
              className="focus-within:ring-2 focus-within:ring-[var(--ring)]"
              key={String(isChoosingClubs)}
              name={`cup-clubs-${season.id}`}
              // With the clubs too, only to remove their error.
              onChange={() => changeValues({ clubIds: values.clubIds, isChoosingClubs })}
            >
              {isChoosingClubs ? "Escolher os clubes" : "Todos os clubes ativos"}
            </RadioPill>
          ))}
        </div>
        {values.isChoosingClubs ? (
          <ClubPicker
            clubIds={values.clubIds}
            error={errors.clubIds}
            onChange={(clubIds) => changeValues({ clubIds })}
          />
        ) : null}
      </fieldset>

      <SeasonFormActions isBusy={isBusy} onCancel={onClose} submitLabel="Ver prévia" />

      {previewedCup ? (
        <SeasonPreviewModal
          confirmLabel="Criar copa"
          loadPreview={async (_skipRollover, signal) => {
            const [cupPreview, clubs] = await Promise.all([
              seasonsApi.previewCup(season.id, previewedCup, signal),
              loadActiveClubs(signal),
            ]);

            return { clubNames: new Map(clubs.map(({ id, name }) => [id, name])), cupPreview };
          }}
          onCancel={() => setPreviewedCup(null)}
          onConfirm={({ cupPreview }) => handleConfirm(previewedCup, cupPreview)}
          seasonAction="createCup"
          title={`Criar copa na temporada ${season.name}`}
        >
          {(preview) => <CupPreviewContent {...preview} repeatInNextSeason={values.repeatInNextSeason} />}
        </SeasonPreviewModal>
      ) : null}
    </form>
  );
}

function ClubPicker({
  clubIds,
  error,
  onChange,
}: Readonly<{
  clubIds: string[];
  error?: string;
  onChange: (clubIds: string[]) => void;
}>) {
  const { list, reload } = useServerList(loadActiveClubs, "Não foi possível carregar os clubes.");

  return (
    <div className="space-y-2">
      <p className="text-sm font-black text-[var(--homepage-panel-text-strong)]" role="status">
        {formatCount(clubIds.length, "clube escolhido", "clubes escolhidos")}
      </p>
      <ServerListContent emptyMessage="Nenhum clube encontrado." list={list} onReload={reload}>
        {(clubs) => (
          <ul className="grid max-h-72 gap-2 overflow-y-auto rounded-[14px] border border-[var(--homepage-panel-divider)] bg-white p-3 sm:grid-cols-2">
            {clubs.map(({ id, name }) => (
              <li key={id}>
                <CheckboxField
                  checked={clubIds.includes(id)}
                  onChange={(isChecked) =>
                    onChange(isChecked ? [...clubIds, id] : clubIds.filter((clubId) => clubId !== id))
                  }
                >
                  {name}
                </CheckboxField>
              </li>
            ))}
          </ul>
        )}
      </ServerListContent>
      {error ? (
        <p className="text-sm font-semibold text-destructive" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
