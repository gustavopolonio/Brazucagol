import type { ComponentProps } from "react";

import { Input } from "@/components/ui/Input";

/** A text field with its label, for the forms of the club management. */
export function ManagementField({ label, ...inputProps }: Readonly<ComponentProps<typeof Input> & { label: string }>) {
  return (
    <label className="block text-sm font-black text-[var(--homepage-panel-text-strong)]">
      {label}
      <Input
        autoComplete="off"
        className="mt-1 h-[50px] w-full rounded-[16px] border border-[var(--homepage-account-item-border)] bg-white px-3 text-base font-bold outline-none focus:border-[var(--ring)] disabled:opacity-60"
        {...inputProps}
      />
    </label>
  );
}
