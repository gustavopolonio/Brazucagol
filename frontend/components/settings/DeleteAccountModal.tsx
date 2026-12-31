"use client";

import { useId, useState, type FormEvent } from "react";

import { useDeleteAccount } from "@/components/settings/useDeleteAccount";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { ServerListContent } from "@/components/ui/ServerListContent";

/** Render it only while it is open, so that the nickname has to be typed again each time. */
export function DeleteAccountModal({ onClose }: Readonly<{ onClose: () => void }>) {
  const { deleteAccount, failureMessage, isDeleting, nicknameList, reloadNickname } = useDeleteAccount();

  // The request cannot be cancelled, so the answer has to be seen.
  function handleClose() {
    if (!isDeleting) {
      onClose();
    }
  }

  return (
    <Modal className="w-full max-w-md overflow-hidden" onClose={handleClose} open title="Excluir conta">
      <div className="space-y-5 text-base font-bold leading-relaxed text-[var(--homepage-panel-text)]">
        <p>
          O seu apelido, o seu avatar e o seu acesso são apagados, e você perde as moedas, os VIPs e os itens. Não dá
          para desfazer.
        </p>
        <p className="text-sm font-semibold">
          Os seus gols, conquistas e mensagens continuam no jogo como &quot;Jogador aposentado&quot;. Os registros dos
          seus pagamentos, com o e-mail da compra, também são guardados. Se você é presidente, o seu clube fica sem
          presidente.
        </p>

        <ServerListContent emptyMessage="Jogador não encontrado." list={nicknameList} onReload={reloadNickname}>
          {([nickname]) => (
            <DeleteAccountForm
              failureMessage={failureMessage}
              isDeleting={isDeleting}
              nickname={nickname}
              onCancel={handleClose}
              onConfirm={() => deleteAccount(onClose)}
            />
          )}
        </ServerListContent>
      </div>
    </Modal>
  );
}

function DeleteAccountForm({
  failureMessage,
  isDeleting,
  nickname,
  onCancel,
  onConfirm,
}: Readonly<{
  failureMessage: string | null;
  isDeleting: boolean;
  nickname: string;
  onCancel: () => void;
  onConfirm: () => void;
}>) {
  const inputId = useId();
  const [typedNickname, setTypedNickname] = useState("");
  const isConfirmed = typedNickname.trim() === nickname.trim();

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (isConfirmed) {
      onConfirm();
    }
  }

  return (
    <form className="space-y-5" onSubmit={handleSubmit}>
      <div className="space-y-1.5">
        <label className="block text-sm font-black text-[var(--homepage-panel-text-strong)]" htmlFor={inputId}>
          Para confirmar, digite o seu apelido: <span className="break-words">{nickname}</span>
        </label>
        <Input
          autoCapitalize="none"
          autoComplete="off"
          className="w-full rounded-[16px] border border-[var(--homepage-panel-divider)] bg-[var(--homepage-panel-surface-subtle)] px-4 py-3 text-base font-semibold text-[var(--homepage-panel-text)] outline-none transition focus:border-[var(--homepage-highlight-border)] focus:bg-white disabled:opacity-60"
          disabled={isDeleting}
          id={inputId}
          onChange={(event) => setTypedNickname(event.target.value)}
          required
          spellCheck={false}
          type="text"
          value={typedNickname}
        />
      </div>

      {failureMessage ? (
        <p className="text-sm text-destructive" role="alert">
          {failureMessage}
        </p>
      ) : null}

      <div className="flex justify-end gap-3">
        <Button
          className="rounded-full px-5 py-3 text-sm font-black"
          disabled={isDeleting}
          onClick={onCancel}
          variant="secondary"
        >
          Cancelar
        </Button>
        <Button
          className="rounded-full px-5 py-3 text-sm font-black"
          disabled={isDeleting || !isConfirmed}
          type="submit"
          variant="destructive"
        >
          {getSubmitLabel()}
        </Button>
      </div>
    </form>
  );

  function getSubmitLabel(): string {
    if (isDeleting) {
      return "Excluindo...";
    }

    return failureMessage ? "Tentar novamente" : "Excluir conta";
  }
}
