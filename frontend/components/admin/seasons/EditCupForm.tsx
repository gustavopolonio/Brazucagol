"use client";

import { useState, type FormEvent } from "react";

import {
  canChangeSquadRule,
  getChangedCupRules,
  getPrizesError,
  toCupRulesFormValues,
  type CupRulesFormValues,
} from "@/components/admin/seasons/admin-seasons-view";
import { PrizeFields, RepeatField, SquadRuleField } from "@/components/admin/seasons/CupRulesFields";
import { SeasonFormActions } from "@/components/admin/seasons/SeasonFormActions";
import { SeasonPreviewModal } from "@/components/admin/seasons/SeasonPreviewModal";
import { CupRulesPreviewContent } from "@/components/admin/seasons/SeasonPreviews";
import { seasonsApi, type SeasonActionRequest } from "@/components/admin/seasons/useAdminSeasons";
import type { CupRules, SeasonCompetition } from "@/lib/admin-seasons-api";

export function EditCupForm({
  cup,
  cupRules,
  isBusy,
  onClose,
  runAction,
  seasonId,
}: Readonly<{
  cup: SeasonCompetition;
  cupRules: CupRules;
  isBusy: boolean;
  onClose: () => void;
  runAction: (request: SeasonActionRequest) => void;
  seasonId: string;
}>) {
  const [values, setValues] = useState<CupRulesFormValues>(() => toCupRulesFormValues(cupRules));
  const [prizesError, setPrizesError] = useState<string>();
  /** The rules of the open preview. */
  const [changedRules, setChangedRules] = useState<Partial<CupRules> | null>(null);
  const currentPrizesError = getPrizesError(values.prizes);
  const isUnchanged = !currentPrizesError && Object.keys(getChangedCupRules(cupRules, values)).length === 0;

  function changeValues(changedValues: Partial<CupRulesFormValues>) {
    setValues((currentValues) => ({ ...currentValues, ...changedValues }));
    setPrizesError(undefined);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPrizesError(currentPrizesError);

    if (!currentPrizesError) {
      setChangedRules(getChangedCupRules(cupRules, values));
    }
  }

  function handleConfirm(confirmedRules: Partial<CupRules>) {
    setChangedRules(null);
    runAction({
      action: async () => {
        await seasonsApi.editCupRules(seasonId, cup.id, confirmedRules);

        return `Regras salvas: ${cup.name}.`;
      },
      onDone: onClose,
      seasonAction: "editCup",
    });
  }

  return (
    <form className="space-y-4" noValidate onSubmit={handleSubmit}>
      <h4 className="font-black text-[var(--homepage-panel-text-strong)]">Editar regras: {cup.name}</h4>
      <PrizeFields error={prizesError} onChange={(prizes) => changeValues({ prizes })} prizes={values.prizes} />
      <SquadRuleField isLocked={!canChangeSquadRule(cup)} onChange={changeValues} usesSquads={values.usesSquads} />
      <RepeatField onChange={changeValues} repeatInNextSeason={values.repeatInNextSeason} />
      <SeasonFormActions isBusy={isBusy} isSubmitDisabled={isUnchanged} onCancel={onClose} submitLabel="Ver prévia" />

      {changedRules ? (
        <SeasonPreviewModal
          confirmLabel="Salvar regras"
          loadPreview={(_skipRollover, signal) =>
            seasonsApi.previewCupRules(seasonId, cup.id, changedRules, signal)
          }
          onCancel={() => setChangedRules(null)}
          onConfirm={() => handleConfirm(changedRules)}
          seasonAction="editCup"
          title={`Editar regras: ${cup.name}`}
        >
          {(changedCupRules) => (
            <CupRulesPreviewContent changedCupRules={changedCupRules} currentCupRules={cupRules} />
          )}
        </SeasonPreviewModal>
      ) : null}
    </form>
  );
}
