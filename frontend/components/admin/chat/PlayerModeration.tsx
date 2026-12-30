"use client";

import { useState, type ReactNode } from "react";

import { AdminList } from "@/components/admin/AdminList";
import { AdminSearchForm } from "@/components/admin/AdminSearchForm";
import {
  getMutedText,
  getMuteTexts,
  getUnmutedText,
  toSingleLineText,
  type ModeratedPlayer,
} from "@/components/admin/chat/admin-chat-view";
import { MutePlayerModal } from "@/components/admin/chat/MutePlayerModal";
import { chatModerationApi, useModerationActions } from "@/components/admin/chat/useChatModeration";
import { useAdminList } from "@/components/admin/useAdminList";
import { ActionFeedbackBox } from "@/components/ui/ActionFeedbackBox";
import { Button } from "@/components/ui/Button";
import type { ActiveChatMute, FoundPlayer, NewChatMute } from "@/lib/admin-chat-api";

type PlayerActions = {
  isBusy: boolean;
  onMute: (player: ModeratedPlayer) => void;
  onUnmute: (player: ModeratedPlayer) => void;
  runningActionId: string | null;
};

function getMuteActionId({ id }: ModeratedPlayer): string {
  return `mute:${id}`;
}

function getUnmuteActionId({ id }: ModeratedPlayer): string {
  return `unmute:${id}`;
}

export function PlayerModeration() {
  const mutesListState = useAdminList<ActiveChatMute>(
    chatModerationApi.getActiveMutes,
    "Não foi possível carregar os jogadores silenciados.",
  );
  const { feedback, isBusy, runAction, runningActionId } = useModerationActions();
  const [searchText, setSearchText] = useState("");
  /** The last search. The number changes with every one, so that the same text loads the players again. */
  const [search, setSearch] = useState({ number: 0, text: "" });
  const [playerToMute, setPlayerToMute] = useState<ModeratedPlayer | null>(null);
  const nextSearch = toSingleLineText(searchText);

  function handleMute(player: ModeratedPlayer, chatMute: NewChatMute) {
    setPlayerToMute(null);
    runAction({
      action: async () => getMutedText(player, await chatModerationApi.setChatMute(player.id, chatMute)),
      actionId: getMuteActionId(player),
      adminAction: "mute",
      refresh: mutesListState.refresh,
    });
  }

  function handleUnmute(player: ModeratedPlayer) {
    runAction({
      action: async () => {
        await chatModerationApi.setChatMute(player.id, null);

        return getUnmutedText(player);
      },
      actionId: getUnmuteActionId(player),
      adminAction: "unmute",
      refresh: mutesListState.refresh,
    });
  }

  const playerActions: PlayerActions = {
    isBusy,
    onMute: setPlayerToMute,
    onUnmute: handleUnmute,
    runningActionId,
  };

  return (
    <div className="space-y-4">
      <h3 className="font-black text-[var(--homepage-panel-text-strong)]">Silenciar jogador</h3>

      <AdminSearchForm
        hint="Uma parte do nome. Também encontra quem está sem clube."
        isDisabled={isBusy}
        isSubmitDisabled={!nextSearch}
        label="Buscar jogador"
        onChange={setSearchText}
        onSubmit={() => setSearch({ number: search.number + 1, text: nextSearch })}
        value={searchText}
      />

      {feedback ? <ActionFeedbackBox feedback={feedback} /> : null}

      {search.text ? <FoundPlayersList key={search.number} playerActions={playerActions} search={search.text} /> : null}

      <h3 className="pt-2 font-black text-[var(--homepage-panel-text-strong)]">Jogadores silenciados</h3>

      <AdminList
        emptyMessage="Nenhum jogador silenciado agora."
        isDisabled={isBusy}
        listState={mutesListState}
        moreLabel="Ver mais silenciados"
        outdatedMessage="Não foi possível atualizar os jogadores silenciados."
      >
        {(chatMute) => <MuteItem chatMute={chatMute} key={chatMute.player.id} playerActions={playerActions} />}
      </AdminList>

      {playerToMute ? (
        <MutePlayerModal
          onCancel={() => setPlayerToMute(null)}
          onConfirm={(chatMute) => handleMute(playerToMute, chatMute)}
          player={playerToMute}
        />
      ) : null}
    </div>
  );
}

/** Render it with another `key` for another search. */
export function FoundPlayersList({
  playerActions,
  search,
}: Readonly<{ playerActions: PlayerActions; search: string }>) {
  const { isBusy, onMute, runningActionId } = playerActions;
  const listState = useAdminList<FoundPlayer>(
    (count, signal) => chatModerationApi.findPlayers(search, count, signal),
    "Não foi possível buscar os jogadores.",
  );

  return (
    <AdminList
      emptyMessage={`Nenhum jogador com "${search}" no nome.`}
      isDisabled={isBusy}
      listState={listState}
      moreLabel="Ver mais jogadores"
      outdatedMessage="Não foi possível carregar mais jogadores."
    >
      {(player) => (
        <PlayerItem details={player.club?.name ?? "Sem clube"} key={player.id} name={player.name}>
          <Button
            aria-label={`Silenciar ${player.name}`}
            className="rounded-full px-4 py-1.5 text-sm font-black"
            disabled={isBusy}
            onClick={() => onMute(player)}
            variant="destructive"
          >
            {runningActionId === getMuteActionId(player) ? "Silenciando..." : "Silenciar"}
          </Button>
          <UnmuteButton player={player} playerActions={playerActions} />
        </PlayerItem>
      )}
    </AdminList>
  );
}

function MuteItem({
  chatMute,
  playerActions,
}: Readonly<{ chatMute: ActiveChatMute; playerActions: PlayerActions }>) {
  const { mutedByText, reasonText, untilText } = getMuteTexts(chatMute);

  return (
    <PlayerItem
      details={
        <>
          {untilText}
          <br />
          {reasonText}
          <br />
          {mutedByText}
        </>
      }
      name={chatMute.player.name}
    >
      <UnmuteButton player={chatMute.player} playerActions={playerActions} />
    </PlayerItem>
  );
}

function PlayerItem({
  children,
  details,
  name,
}: Readonly<{
  /** The buttons. */
  children: ReactNode;
  details: ReactNode;
  name: string;
}>) {
  return (
    <li className="rounded-[18px] border border-[var(--homepage-panel-divider)] bg-white p-3">
      <p className="font-black wrap-anywhere text-[var(--homepage-panel-text-strong)]">{name}</p>
      <p className="text-sm font-semibold wrap-anywhere text-[var(--homepage-panel-text-muted)]">{details}</p>
      <div className="mt-2 flex flex-wrap gap-2">{children}</div>
    </li>
  );
}

function UnmuteButton({
  player,
  playerActions: { isBusy, onUnmute, runningActionId },
}: Readonly<{ player: ModeratedPlayer; playerActions: PlayerActions }>) {
  return (
    <Button
      aria-label={`Tirar o silêncio de ${player.name}`}
      className="rounded-full px-4 py-1.5 text-sm font-black"
      disabled={isBusy}
      onClick={() => onUnmute(player)}
      variant="secondary"
    >
      {runningActionId === getUnmuteActionId(player) ? "Liberando..." : "Tirar o silêncio"}
    </Button>
  );
}
