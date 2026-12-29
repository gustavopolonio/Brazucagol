"use client";

import { useCallback, useState } from "react";

import { AdminField } from "@/components/admin/AdminField";
import { parseId, type ModeratedPlayer } from "@/components/admin/chat/admin-chat-view";
import { useServerList } from "@/components/session/useServerList";
import { availableTransferClubs } from "@/components/switch-club/switch-club-data";
import { CLUB_ROLE_LABELS, toClubOption, type ClubOption } from "@/components/switch-club/switch-club-view";
import { ClubCrest } from "@/components/ui/ClubCrest";
import { Input } from "@/components/ui/Input";
import { RadioPill } from "@/components/ui/RadioPill";
import { Select } from "@/components/ui/Select";
import { ServerListContent } from "@/components/ui/ServerListContent";
import { SERVER_URL } from "@/lib/server-url";
import { transferApi, type ClubPlayer } from "@/lib/transfer-api";

const MOCK_CLUB_PLAYERS: ClubPlayer[] = [
  { id: "00000000-0000-4000-8000-000000000001", name: "Canhotinha10", role: "captain" },
  { id: "00000000-0000-4000-8000-000000000002", name: "Zagueirão", role: "player" },
];

const loadClubs: (signal: AbortSignal) => Promise<ClubOption[]> = SERVER_URL
  ? async (signal) => (await transferApi.getClubs(signal)).map(toClubOption)
  : async () => availableTransferClubs;

const loadClubPlayers: (clubId: string, signal: AbortSignal) => Promise<ClubPlayer[]> = SERVER_URL
  ? (clubId, signal) => transferApi.getClubPlayers(clubId, signal)
  : async () => MOCK_CLUB_PLAYERS;

/** In a club, or by the id: the API has no other way to find a player, and one without a club is in no list. */
export function PlayerPicker({
  isDisabled,
  onChange,
}: Readonly<{
  isDisabled: boolean;
  onChange: (player: ModeratedPlayer | null) => void;
}>) {
  const [isById, setIsById] = useState(false);

  function handleModeChange(isNextById: boolean) {
    setIsById(isNextById);
    onChange(null);
  }

  return (
    <div className="space-y-3">
      <fieldset className="flex flex-wrap gap-2 text-sm text-[var(--homepage-panel-text)]" disabled={isDisabled}>
        <legend className="mb-1.5 text-sm font-black text-[var(--homepage-panel-text-strong)]">Jogador</legend>
        <RadioPill
          checked={!isById}
          className="focus-within:ring-2 focus-within:ring-[var(--ring)]"
          name="player-picker-mode"
          onChange={() => handleModeChange(false)}
        >
          Escolher no clube
        </RadioPill>
        <RadioPill
          checked={isById}
          className="focus-within:ring-2 focus-within:ring-[var(--ring)]"
          name="player-picker-mode"
          onChange={() => handleModeChange(true)}
        >
          Pelo código
        </RadioPill>
      </fieldset>

      {isById ? (
        <PlayerIdInput isDisabled={isDisabled} onChange={onChange} />
      ) : (
        <ClubPlayerPicker isDisabled={isDisabled} onChange={onChange} />
      )}
    </div>
  );
}

function PlayerIdInput({
  isDisabled,
  onChange,
}: Readonly<{ isDisabled: boolean; onChange: (player: ModeratedPlayer | null) => void }>) {
  const [playerIdText, setPlayerIdText] = useState("");

  function handleChange(text: string) {
    const playerId = parseId(text);

    setPlayerIdText(text);
    onChange(playerId ? { id: playerId, name: null } : null);
  }

  return (
    <AdminField
      error={playerIdText.trim() && !parseId(playerIdText) ? "Este código não é válido." : undefined}
      hint="Para quem está sem clube."
      label="Código do jogador"
    >
      {(inputProps) => (
        <Input
          {...inputProps}
          autoComplete="off"
          disabled={isDisabled}
          onChange={(event) => handleChange(event.target.value)}
          type="text"
          value={playerIdText}
        />
      )}
    </AdminField>
  );
}

function ClubPlayerPicker({
  isDisabled,
  onChange,
}: Readonly<{ isDisabled: boolean; onChange: (player: ModeratedPlayer | null) => void }>) {
  const [clubId, setClubId] = useState("");
  const { list, reload } = useServerList(loadClubs, "Não foi possível carregar os clubes.");

  function handleClubChange(nextClubId: string) {
    setClubId(nextClubId);
    onChange(null);
  }

  return (
    <ServerListContent emptyMessage="Nenhum clube encontrado." list={list} onReload={reload}>
      {(clubs) => (
        <div className="space-y-3">
          <Select
            aria-label="Selecionar clube do jogador"
            disabled={isDisabled}
            onValueChange={handleClubChange}
            options={clubs.map((club) => ({
              label: club.name,
              leadingContent: <ClubCrest {...club} />,
              value: club.id,
            }))}
            placeholder="Escolha o clube do jogador"
            value={clubId}
          />
          {clubId ? (
            <ClubPlayerSelect clubId={clubId} isDisabled={isDisabled} key={clubId} onChange={onChange} />
          ) : null}
        </div>
      )}
    </ServerListContent>
  );
}

/** Render it with the club as `key`, so that it never shows the players of another club. */
function ClubPlayerSelect({
  clubId,
  isDisabled,
  onChange,
}: Readonly<{
  clubId: string;
  isDisabled: boolean;
  onChange: (player: ModeratedPlayer | null) => void;
}>) {
  const [playerId, setPlayerId] = useState("");
  const loadPlayers = useCallback((signal: AbortSignal) => loadClubPlayers(clubId, signal), [clubId]);
  const { list, reload } = useServerList(loadPlayers, "Não foi possível carregar os jogadores deste clube.");

  return (
    <ServerListContent emptyMessage="Este clube não tem jogadores." list={list} onReload={reload}>
      {(clubPlayers) => (
        <Select
          aria-label="Selecionar jogador"
          disabled={isDisabled}
          onValueChange={(nextPlayerId) => {
            setPlayerId(nextPlayerId);
            onChange(clubPlayers.find(({ id }) => id === nextPlayerId) ?? null);
          }}
          options={clubPlayers.map(({ id, name, role }) => ({
            description: CLUB_ROLE_LABELS[role],
            label: name,
            value: id,
          }))}
          placeholder="Escolha o jogador"
          value={playerId}
        />
      )}
    </ServerListContent>
  );
}
