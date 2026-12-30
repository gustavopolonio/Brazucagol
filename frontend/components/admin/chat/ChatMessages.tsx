"use client";

import { useState, type ReactNode } from "react";

import { AdminList } from "@/components/admin/AdminList";
import { AdminSearchForm } from "@/components/admin/AdminSearchForm";
import { getMessageDetailsText, toSingleLineText } from "@/components/admin/chat/admin-chat-view";
import {
  chatModerationApi,
  useModerationActions,
  type ModerationRequest,
} from "@/components/admin/chat/useChatModeration";
import { useAdminList } from "@/components/admin/useAdminList";
import { useServerList } from "@/components/session/useServerList";
import { availableTransferClubs } from "@/components/switch-club/switch-club-data";
import { toClubOption, type ClubOption } from "@/components/switch-club/switch-club-view";
import { ActionFeedbackBox } from "@/components/ui/ActionFeedbackBox";
import { Button } from "@/components/ui/Button";
import { ClubCrest } from "@/components/ui/ClubCrest";
import { ConfirmationModal } from "@/components/ui/ConfirmationModal";
import { RadioPill } from "@/components/ui/RadioPill";
import { Select } from "@/components/ui/Select";
import { ServerListContent } from "@/components/ui/ServerListContent";
import type { AdminChatMessage, ChatMessageFilters, ModeratedChatScope } from "@/lib/admin-chat-api";
import { SERVER_URL } from "@/lib/server-url";
import { transferApi } from "@/lib/transfer-api";

const SCOPE_OPTIONS: { label: string; value: ModeratedChatScope }[] = [
  { label: "Chat global", value: "global" },
  { label: "Chats dos clubes", value: "club" },
];

const EVERY_CLUB = "every-club";

const loadClubs: (signal: AbortSignal) => Promise<ClubOption[]> = SERVER_URL
  ? async (signal) => (await transferApi.getClubs(signal)).map(toClubOption)
  : async () => availableTransferClubs;

export function ChatMessages() {
  const [searchText, setSearchText] = useState("");
  const [filters, setFilters] = useState<ChatMessageFilters>({ clubId: null, scope: "global", search: "" });
  // Changes with every search, so that the same one loads the messages again.
  const [searchNumber, setSearchNumber] = useState(1);
  const { feedback, isBusy, runAction, runningActionId } = useModerationActions();

  /** With what is written in the input too, so that the list never ignores it. */
  function searchMessages(changedFilters: Partial<ChatMessageFilters>) {
    setFilters({ ...filters, ...changedFilters, search: toSingleLineText(searchText) });
    setSearchNumber(searchNumber + 1);
  }

  return (
    <div className="space-y-4">
      <h3 className="font-black text-[var(--homepage-panel-text-strong)]">Mensagens</h3>

      <fieldset className="flex flex-wrap gap-2 text-sm text-[var(--homepage-panel-text)]" disabled={isBusy}>
        <legend className="sr-only">Chat das mensagens</legend>
        {SCOPE_OPTIONS.map(({ label, value }) => (
          <RadioPill
            checked={filters.scope === value}
            className="focus-within:ring-2 focus-within:ring-[var(--ring)]"
            key={value}
            name="chat-messages-scope"
            onChange={() => searchMessages({ scope: value })}
          >
            {label}
          </RadioPill>
        ))}
      </fieldset>

      {filters.scope === "club" ? (
        <ClubFilter clubId={filters.clubId} isDisabled={isBusy} onChange={(clubId) => searchMessages({ clubId })} />
      ) : null}

      <AdminSearchForm
        hint="Uma parte do texto. Vazio, mostra as últimas mensagens."
        isDisabled={isBusy}
        label="Buscar nas mensagens"
        onChange={setSearchText}
        onSubmit={() => searchMessages({})}
        value={searchText}
      />

      {feedback ? <ActionFeedbackBox feedback={feedback} /> : null}

      <MessageList
        filters={filters}
        isBusy={isBusy}
        key={searchNumber}
        runAction={runAction}
        runningActionId={runningActionId}
      />
    </div>
  );
}

function ClubFilter({
  clubId,
  isDisabled,
  onChange,
}: Readonly<{
  clubId: string | null;
  isDisabled: boolean;
  onChange: (clubId: string | null) => void;
}>) {
  const { list, reload } = useServerList(loadClubs, "Não foi possível carregar os clubes.");

  return (
    <ServerListContent emptyMessage="Nenhum clube encontrado." list={list} onReload={reload}>
      {(clubs) => (
        <Select
          aria-label="Clube das mensagens"
          disabled={isDisabled}
          onValueChange={(value) => onChange(value === EVERY_CLUB ? null : value)}
          options={[
            { label: "Todos os clubes", value: EVERY_CLUB },
            ...clubs.map((club) => ({
              label: club.name,
              leadingContent: <ClubCrest {...club} />,
              value: club.id,
            })),
          ]}
          value={clubId ?? EVERY_CLUB}
        />
      )}
    </ServerListContent>
  );
}

/** Render it with another `key` when the filters change. */
function MessageList({
  filters,
  isBusy,
  runAction,
  runningActionId,
}: Readonly<{
  filters: ChatMessageFilters;
  isBusy: boolean;
  runAction: (request: ModerationRequest) => void;
  runningActionId: string | null;
}>) {
  const listState = useAdminList<AdminChatMessage>(
    (count, signal) => chatModerationApi.getLatestMessages(filters, count, signal),
    "Não foi possível carregar as mensagens.",
  );
  const [messageToDelete, setMessageToDelete] = useState<AdminChatMessage | null>(null);

  function handleConfirmDeletion() {
    if (messageToDelete) {
      const { id, scope } = messageToDelete;

      runAction({
        action: async () => {
          await chatModerationApi.deleteMessage(scope, id);

          return "Mensagem apagada.";
        },
        actionId: id,
        adminAction: "deleteMessage",
        refresh: listState.refresh,
      });
    }

    setMessageToDelete(null);
  }

  return (
    <>
      <AdminList
        emptyMessage={filters.search ? "Nenhuma mensagem com este texto." : "Nenhuma mensagem ainda."}
        isDisabled={isBusy}
        listState={listState}
        moreLabel="Ver mensagens mais antigas"
        outdatedMessage="Não foi possível atualizar as mensagens."
      >
        {(message) => (
          <MessageItem
            isBusy={isBusy}
            isDeleting={runningActionId === message.id}
            key={message.id}
            message={message}
            onDelete={() => setMessageToDelete(message)}
          />
        )}
      </AdminList>

      <ConfirmationModal
        confirmLabel="Apagar mensagem"
        message="Apagar esta mensagem? Não dá para desfazer por aqui."
        onCancel={() => setMessageToDelete(null)}
        onConfirm={handleConfirmDeletion}
        open={messageToDelete !== null}
      >
        {messageToDelete ? (
          <blockquote className="border-l-4 border-[var(--homepage-panel-divider)] pl-3">
            <p className="text-sm font-black wrap-anywhere text-[var(--homepage-panel-text-strong)]">
              {messageToDelete.sender.name}
            </p>
            <MessageBody>{messageToDelete.body}</MessageBody>
          </blockquote>
        ) : null}
      </ConfirmationModal>
    </>
  );
}

function MessageItem({
  isBusy,
  isDeleting,
  message,
  onDelete,
}: Readonly<{
  isBusy: boolean;
  isDeleting: boolean;
  message: AdminChatMessage;
  onDelete: () => void;
}>) {
  const { body, isDeleted, sender } = message;

  return (
    <li className="rounded-[18px] border border-[var(--homepage-panel-divider)] bg-white p-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-black wrap-anywhere text-[var(--homepage-panel-text-strong)]">{sender.name}</p>
          <p className="text-xs font-bold text-[var(--homepage-panel-text-muted)]">{getMessageDetailsText(message)}</p>
        </div>
        {isDeleted ? (
          <span className="shrink-0 py-1.5 text-xs font-black uppercase text-destructive">Apagada</span>
        ) : (
          <Button
            aria-label={`Apagar a mensagem de ${sender.name}: ${body}`}
            className="shrink-0 rounded-full px-4 py-1.5 text-sm font-black"
            disabled={isBusy}
            onClick={onDelete}
            variant="destructive"
          >
            {isDeleting ? "Apagando..." : "Apagar"}
          </Button>
        )}
      </div>
      <MessageBody>{body}</MessageBody>
    </li>
  );
}

function MessageBody({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <p className="mt-1 text-sm font-semibold whitespace-pre-wrap wrap-anywhere text-[var(--homepage-panel-text)]">
      {children}
    </p>
  );
}
