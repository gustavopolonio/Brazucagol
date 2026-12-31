"use client";

import { useId, useState, type FormEvent } from "react";

import { getInstagramHandleError, getShareClaimView } from "@/components/share/share-view";
import { useShareClaim } from "@/components/share/useShareClaim";
import { ActionFeedbackBox } from "@/components/ui/ActionFeedbackBox";
import { Button } from "@/components/ui/Button";
import { InfoBox } from "@/components/ui/InfoBox";
import { Input } from "@/components/ui/Input";
import { ServerDataContent } from "@/components/ui/ServerDataContent";
import type { ShareClaim } from "@/lib/share-claims-api";

export function ShareClaimBox() {
  const { content, feedback, isSending, reload, send } = useShareClaim();

  return (
    <div className="space-y-3">
      {feedback ? <ActionFeedbackBox feedback={feedback} /> : null}
      <ServerDataContent content={content} onReload={reload}>
        {(claim) => <ShareClaimContent claim={claim} isSending={isSending} onSend={send} />}
      </ServerDataContent>
    </div>
  );
}

function ShareClaimContent({
  claim,
  isSending,
  onSend,
}: Readonly<{
  claim: ShareClaim | null;
  isSending: boolean;
  onSend: (typedHandle: string) => void;
}>) {
  const { canSend, text, title } = getShareClaimView(claim);

  return (
    <>
      {title ? (
        <InfoBox>
          <strong className="font-black">{title}.</strong> {text}
        </InfoBox>
      ) : null}
      {canSend ? <ShareClaimForm isRepeated={claim !== null} isSending={isSending} onSend={onSend} /> : null}
    </>
  );
}

function ShareClaimForm({
  isRepeated,
  isSending,
  onSend,
}: Readonly<{
  /** Another claim, after one that was rejected. */
  isRepeated: boolean;
  isSending: boolean;
  onSend: (typedHandle: string) => void;
}>) {
  const [handle, setHandle] = useState("");
  const [error, setError] = useState<string>();
  const id = useId();
  const descriptionId = `${id}-description`;

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const handleError = getInstagramHandleError(handle);
    setError(handleError);

    if (!handleError) {
      onSend(handle);
    }
  }

  return (
    <form className="space-y-2" noValidate onSubmit={handleSubmit}>
      <label className="block text-sm font-black text-[var(--homepage-panel-text-strong)]" htmlFor={id}>
        O @ do seu Instagram
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <Input
          aria-describedby={descriptionId}
          aria-invalid={error !== undefined}
          autoCapitalize="none"
          autoComplete="off"
          autoCorrect="off"
          className="min-w-0 flex-1 rounded-[14px] border border-[var(--homepage-account-item-border)] bg-white px-4 py-3 text-base font-bold text-[var(--homepage-panel-text-strong)] aria-invalid:border-destructive"
          disabled={isSending}
          id={id}
          onChange={(event) => {
            setHandle(event.target.value);
            setError(undefined);
          }}
          placeholder="@seu.perfil"
          spellCheck={false}
          type="text"
          value={handle}
        />
        <Button className="rounded-full px-6 py-3 text-sm font-black" disabled={isSending} type="submit" variant="primary">
          {isSending ? "Enviando..." : isRepeated ? "Enviar de novo" : "Já postei"}
        </Button>
      </div>
      <p className={`text-sm font-semibold ${error ? "text-destructive" : ""}`} id={descriptionId}>
        {error ?? "O mesmo perfil que postou o Story. Envie enquanto ele ainda está no ar: um Story dura 24 horas."}
      </p>
    </form>
  );
}
