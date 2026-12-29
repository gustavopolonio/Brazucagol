"use client";

import { useId, useState, type FormEvent } from "react";

import { getNicknameError } from "@/components/create-player/create-player-view";
import { StepButtons } from "@/components/create-player/StepButtons";
import { Input } from "@/components/ui/Input";

export function NicknameStep({
  nickname,
  onContinue,
  onNicknameChange,
}: Readonly<{
  nickname: string;
  onContinue: () => void;
  onNicknameChange: (nickname: string) => void;
}>) {
  const [hasTriedToContinue, setHasTriedToContinue] = useState(false);
  const inputId = useId();
  const messageId = `${inputId}-message`;
  const nicknameError = getNicknameError(nickname);
  const shownError = hasTriedToContinue ? nicknameError : null;

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setHasTriedToContinue(true);

    if (nicknameError) {
      event.currentTarget.querySelector("input")?.focus();
    } else {
      onContinue();
    }
  }

  return (
    <form className="space-y-5" noValidate onSubmit={handleSubmit}>
      <div>
        <label
          className="mb-2 block text-xs font-black uppercase tracking-[0.16em] text-[var(--homepage-panel-text-muted)]"
          htmlFor={inputId}
        >
          Apelido
        </label>
        <Input
          aria-describedby={messageId}
          aria-invalid={shownError !== null}
          autoComplete="nickname"
          className="h-[50px] w-full rounded-[16px] border border-[var(--homepage-account-item-border)] bg-white px-4 text-base font-black text-[var(--homepage-panel-text-strong)] outline-none focus:border-[var(--ring)] focus:ring-2 focus:ring-[rgba(78,182,255,0.22)] aria-invalid:border-destructive"
          id={inputId}
          onChange={(event) => onNicknameChange(event.target.value)}
          type="text"
          value={nickname}
        />
        <p
          aria-live="polite"
          className={`mt-2 text-sm font-semibold ${shownError ? "text-destructive" : "text-[var(--homepage-panel-text)]"}`}
          id={messageId}
        >
          {shownError ?? "De 3 a 100 caracteres."}
        </p>
      </div>
      <StepButtons />
    </form>
  );
}
