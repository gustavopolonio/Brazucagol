import type { ReactNode } from "react";

import { AdminField } from "@/components/admin/AdminField";
import {
  PLACEMENT_LABELS,
  type CupRulesFormValues,
  type PrizeFormValues,
} from "@/components/admin/seasons/admin-seasons-view";
import { Input } from "@/components/ui/Input";

const PRIZE_INPUTS = [
  { field: "vipQuantity", label: "VIPs de 24 h", maxLength: 4 },
  { field: "coins", label: "moedas", maxLength: 7 },
] as const;

export function CheckboxField({
  checked,
  children,
  hint,
  isDisabled = false,
  onChange,
}: Readonly<{
  checked: boolean;
  children: ReactNode;
  hint?: string;
  isDisabled?: boolean;
  onChange: (isChecked: boolean) => void;
}>) {
  return (
    <label className={`flex items-start gap-3 ${isDisabled ? "opacity-60" : "cursor-pointer"}`}>
      <input
        checked={checked}
        className="mt-0.5 h-5 w-5 shrink-0"
        disabled={isDisabled}
        onChange={(event) => onChange(event.target.checked)}
        type="checkbox"
      />
      <span className="min-w-0">
        <span className="block text-sm font-black text-[var(--homepage-panel-text-strong)]">{children}</span>
        {hint ? (
          <span className="text-sm font-semibold text-[var(--homepage-panel-text-muted)]">{hint}</span>
        ) : null}
      </span>
    </label>
  );
}

export function PrizeFields({
  error,
  onChange,
  prizes,
}: Readonly<{
  error?: string;
  onChange: (prizes: PrizeFormValues[]) => void;
  prizes: PrizeFormValues[];
}>) {
  return (
    <fieldset className="space-y-3">
      <legend className="mb-1.5 text-sm font-black text-[var(--homepage-panel-text-strong)]">Prêmios do clube</legend>
      <p className="text-sm font-semibold text-[var(--homepage-panel-text-muted)]">
        Deixe em branco as últimas colocações sem prêmio. Tudo em branco é uma copa sem prêmios.
      </p>
      {prizes.map((prize, prizeIndex) => (
        <div className="grid grid-cols-2 gap-3" key={PLACEMENT_LABELS[prizeIndex]}>
          {PRIZE_INPUTS.map(({ field, label, maxLength }) => (
            <AdminField key={field} label={`${PLACEMENT_LABELS[prizeIndex]}: ${label}`}>
              {(inputProps) => (
                <Input
                  {...inputProps}
                  autoComplete="off"
                  inputMode="numeric"
                  maxLength={maxLength}
                  onChange={(event) =>
                    onChange(
                      prizes.map((currentPrize, index) =>
                        index === prizeIndex ? { ...currentPrize, [field]: event.target.value } : currentPrize,
                      ),
                    )
                  }
                  placeholder="0"
                  type="text"
                  value={prize[field]}
                />
              )}
            </AdminField>
          ))}
        </div>
      ))}
      {error ? (
        <p className="text-sm font-semibold text-destructive" role="alert">
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}

export function SquadRuleField({
  isLocked = false,
  onChange,
  usesSquads,
}: Readonly<{
  isLocked?: boolean;
  onChange: (changedValues: Partial<CupRulesFormValues>) => void;
  usesSquads: boolean;
}>) {
  return (
    <CheckboxField
      checked={usesSquads}
      hint={
        isLocked
          ? "Não pode mais mudar, porque a copa já começou."
          : "Só os gols de quem o clube escalar somam ao placar. Sem ninguém escalado, nenhum gol soma."
      }
      isDisabled={isLocked}
      onChange={(isChecked) => onChange({ usesSquads: isChecked })}
    >
      Usa escalação
    </CheckboxField>
  );
}

export function RepeatField({
  onChange,
  repeatInNextSeason,
}: Readonly<{
  onChange: (changedValues: Partial<CupRulesFormValues>) => void;
  repeatInNextSeason: boolean;
}>) {
  return (
    <CheckboxField
      checked={repeatInNextSeason}
      hint="Quando a temporada virar, a copa é criada de novo com as mesmas regras e todos os clubes ativos."
      onChange={(isChecked) => onChange({ repeatInNextSeason: isChecked })}
    >
      Repetir na próxima temporada
    </CheckboxField>
  );
}
