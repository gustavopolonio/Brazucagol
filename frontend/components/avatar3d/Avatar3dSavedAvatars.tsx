"use client";

import { Check, Trash2 } from "lucide-react";
import { useId, useState, type FormEvent } from "react";

import { ActionFeedbackBox } from "@/components/ui/ActionFeedbackBox";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { ServerDataContent } from "@/components/ui/ServerDataContent";

import type { Avatar3dConfig } from "./avatar3dConfig";
import { isSameAvatar3dConfig } from "./avatar3dOptions";
import { CREATE_SAVED_AVATAR_ACTION_ID, useSavedAvatars } from "./useSavedAvatars";

// The same limit as the API.
const MAX_NAME_LENGTH = 40;

type Avatar3dSavedAvatarsProps = {
  // The look in the preview: it is the one that is kept in the list.
  draftConfig: Avatar3dConfig;
  equippedConfig: Avatar3dConfig;
  onEquipped: (config: Avatar3dConfig) => void;
};

/** The looks that the player keeps with a name, to use again later. */
export function Avatar3dSavedAvatars({ draftConfig, equippedConfig, onEquipped }: Readonly<Avatar3dSavedAvatarsProps>) {
  const { content, createSavedAvatar, deleteSavedAvatar, equipSavedAvatar, feedback, reload, runningActionId } = useSavedAvatars();
  const [name, setName] = useState("");
  const [deletingAvatarId, setDeletingAvatarId] = useState<string | null>(null);
  const nameInputId = useId();
  const isBusy = runningActionId !== null;
  const trimmedName = name.trim();

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (trimmedName) createSavedAvatar(trimmedName, draftConfig, () => setName(""));
  }

  return (
    <div className="space-y-4">
      <form className="space-y-2 rounded-[14px] border border-[var(--homepage-panel-divider)] bg-white/80 p-4" onSubmit={handleSubmit}>
        <label className="block text-sm font-black uppercase tracking-[0.12em] text-[var(--homepage-record-label)]" htmlFor={nameInputId}>
          Guardar o visual da prévia
        </label>
        <div className="flex flex-wrap gap-2">
          <Input
            autoComplete="off"
            className="h-11 min-w-0 flex-1 rounded-[12px] border border-[var(--homepage-panel-divider)] bg-white px-3 font-bold text-[var(--homepage-panel-text-strong)] outline-none focus:border-[var(--homepage-highlight-border)]"
            id={nameInputId}
            maxLength={MAX_NAME_LENGTH}
            onChange={(event) => setName(event.target.value)}
            placeholder="Nome do avatar"
            value={name}
          />
          <Button disabled={isBusy || !trimmedName} radius="xl" size="md" type="submit" variant="primary">
            {runningActionId === CREATE_SAVED_AVATAR_ACTION_ID ? "Guardando..." : "Guardar"}
          </Button>
        </div>
      </form>

      {feedback ? <ActionFeedbackBox feedback={feedback} /> : null}

      <ServerDataContent content={content} onReload={reload}>
        {(savedAvatars) =>
          savedAvatars.length === 0 ? (
            <p className="text-sm font-semibold text-[var(--homepage-panel-text-strong)]">Você ainda não tem avatares salvos.</p>
          ) : (
            <>
              <p className="text-sm font-semibold text-[var(--homepage-panel-text-strong)]">
                Equipar já troca o seu avatar no jogo. As mudanças da prévia que você não salvou são descartadas.
              </p>
              <ul className="space-y-2">
                {savedAvatars.map((savedAvatar) => {
                  const isEquipped = isSameAvatar3dConfig(savedAvatar.config, equippedConfig);

                  return (
                    <li
                      className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-[var(--homepage-panel-divider)] bg-white px-4 py-3"
                      key={savedAvatar.id}
                    >
                      <span className="min-w-0 flex-1 break-words font-black text-[var(--homepage-panel-text-strong)]">{savedAvatar.name}</span>
                      {deletingAvatarId === savedAvatar.id ? (
                        <span className="flex flex-wrap items-center gap-2">
                          <Button
                            autoFocus
                            disabled={isBusy}
                            onClick={() => {
                              setDeletingAvatarId(null);
                              deleteSavedAvatar(savedAvatar);
                            }}
                            radius="xl"
                            size="sm"
                            variant="destructive"
                          >
                            Confirmar exclusão
                          </Button>
                          <Button onClick={() => setDeletingAvatarId(null)} radius="xl" size="sm" variant="secondary">
                            Cancelar
                          </Button>
                        </span>
                      ) : (
                        <span className="flex items-center gap-2">
                          {isEquipped ? (
                            <span className="flex items-center gap-1 text-sm font-black text-[var(--rounds-highlight-text)]">
                              <Check aria-hidden className="h-4 w-4" strokeWidth={3} />
                              Em uso
                            </span>
                          ) : (
                            <Button
                              aria-label={`Equipar ${savedAvatar.name}`}
                              disabled={isBusy}
                              onClick={() => equipSavedAvatar(savedAvatar, onEquipped)}
                              radius="xl"
                              size="sm"
                              variant="secondary"
                            >
                              Equipar
                            </Button>
                          )}
                          <Button
                            aria-label={`Excluir ${savedAvatar.name}`}
                            className="flex items-center justify-center text-[var(--homepage-panel-text)] enabled:hover:text-destructive"
                            disabled={isBusy}
                            onClick={() => setDeletingAvatarId(savedAvatar.id)}
                            radius="xl"
                            size="icon"
                          >
                            <Trash2 aria-hidden className="h-4 w-4" strokeWidth={2.5} />
                          </Button>
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </>
          )
        }
      </ServerDataContent>
    </div>
  );
}
