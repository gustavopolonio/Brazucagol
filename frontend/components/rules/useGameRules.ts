"use client";

import { mockGameRules } from "@/components/rules/game-rules-data";
import { useServerData } from "@/components/session/useServerData";
import { gameRulesApi, type GameRules } from "@/lib/game-rules-api";
import type { ServerData } from "@/lib/server-list";
import { SERVER_URL } from "@/lib/server-url";

type GameRulesContent = { content: ServerData<GameRules>; reload: () => void };

function useServerGameRules(): GameRulesContent {
  return useServerData(gameRulesApi.getGameRules, "Não foi possível carregar as regras e os prêmios.");
}

const MOCK_CONTENT: GameRulesContent = { content: { data: mockGameRules, status: "ready" }, reload: () => {} };

export const useGameRules = SERVER_URL ? useServerGameRules : () => MOCK_CONTENT;
