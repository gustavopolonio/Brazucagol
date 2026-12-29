"use client";

import { useId, type ReactNode } from "react";

/** The look of the inputs of the administration. */
const ADMIN_INPUT_CLASS_NAME =
  "w-full rounded-[16px] border border-[var(--homepage-panel-divider)] bg-[var(--homepage-panel-surface-subtle)] px-4 py-3 text-base font-semibold text-[var(--homepage-panel-text)] outline-none transition placeholder:text-[var(--homepage-panel-text-muted)] focus:border-[var(--homepage-highlight-border)] focus:bg-white disabled:opacity-60 aria-invalid:border-destructive";

type FieldInputProps = {
  "aria-describedby": string | undefined;
  "aria-invalid": boolean;
  className: string;
  id: string;
};

/** A label, an input that receives `inputProps`, and what is wrong with it. */
export function AdminField({
  children,
  error,
  hint,
  label,
}: Readonly<{
  children: (inputProps: FieldInputProps) => ReactNode;
  error?: string;
  hint?: string;
  label: string;
}>) {
  const id = useId();
  const descriptionId = `${id}-description`;
  const description = error ?? hint;

  return (
    <div className="space-y-1.5">
      <label className="block text-sm font-black text-[var(--homepage-panel-text-strong)]" htmlFor={id}>
        {label}
      </label>
      {children({
        "aria-describedby": description ? descriptionId : undefined,
        "aria-invalid": error !== undefined,
        className: ADMIN_INPUT_CLASS_NAME,
        id,
      })}
      {description ? (
        <p
          className={`text-sm font-semibold ${error ? "text-destructive" : "text-[var(--homepage-panel-text-muted)]"}`}
          id={descriptionId}
        >
          {description}
        </p>
      ) : null}
    </div>
  );
}
