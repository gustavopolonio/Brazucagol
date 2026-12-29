import { env } from "@/env";
import { redisClient } from "@/lib/redis";
import { getPlayerById } from "@/repositories/playerRepository";
import { buildCooldownKey } from "@/services/cooldown";
import { GoalActionType } from "@/types/goal.types";
import { db } from "@/lib/drizzle";
import { isFiniteNumber } from "@/utils";
import {
  getNextAutoGoalTimestamp,
  isVipActive,
  resolveCooldownTtlInSeconds,
} from "@/utils/gameplay";
import {
  AUTO_GOAL_SCHEDULE_KEY,
  GAMEPLAY_ONLINE_PLAYERS_KEY,
  ONLINE_PLAYERS_COUNT_CACHE_KEY,
} from "@/redis/keys/gameplayPresence";

const MANUAL_COOLDOWN_ACTIONS: GoalActionType[] = ["penalty", "free_kick", "trail"];
const PRESENCE_CLEANUP_COOLDOWN_ACTIONS: GoalActionType[] = [
  "auto",
  "penalty",
  "free_kick",
  "trail",
];

const CLEANUP_OFFLINE_PRESENCE_SCRIPT = `
local onlinePlayersKey = KEYS[1]
local autoGoalScheduleKey = KEYS[2]
local cutoffTimestamp = tonumber(ARGV[1])
local actionTypesCount = tonumber(ARGV[2])
local removedPlayerIds = {}

-- "(" leaves out the cutoff itself: a player seen exactly ONLINE_WINDOW_MS ago is still online
local candidatePlayerIds = redis.call("zrangebyscore", onlinePlayersKey, 0, "(" .. ARGV[1])

for _, playerId in ipairs(candidatePlayerIds) do
  local lastSeenTimestamp = redis.call("zscore", onlinePlayersKey, playerId)

  if lastSeenTimestamp and tonumber(lastSeenTimestamp) < cutoffTimestamp then
    redis.call("zrem", onlinePlayersKey, playerId)
    redis.call("zrem", autoGoalScheduleKey, playerId)

    for actionTypeIndex = 1, actionTypesCount do
      local actionType = ARGV[2 + actionTypeIndex]
      redis.call("del", "cooldown:v1:" .. actionType .. ":" .. playerId)
    end

    table.insert(removedPlayerIds, playerId)
  end
end

return removedPlayerIds
`;

// Only shortens: never creates a cooldown, never schedules a player who is not in the schedule
const CAP_COOLDOWNS_SCRIPT = `
local autoGoalScheduleKey = KEYS[1]
local playerId = ARGV[1]
local maximumCooldownSeconds = tonumber(ARGV[2])
local maximumAutoGoalTimestamp = tonumber(ARGV[3])

for keyIndex = 2, #KEYS do
  if redis.call("pttl", KEYS[keyIndex]) > maximumCooldownSeconds * 1000 then
    redis.call("expire", KEYS[keyIndex], maximumCooldownSeconds)
  end
end

local nextAutoGoalTimestamp = redis.call("zscore", autoGoalScheduleKey, playerId)

if nextAutoGoalTimestamp and tonumber(nextAutoGoalTimestamp) > maximumAutoGoalTimestamp then
  redis.call("zadd", autoGoalScheduleKey, ARGV[3], playerId)
end

return 1
`;

// Never throws: the VIP is already saved in the database when this runs
export async function capCooldownsForActiveVip(playerId: string): Promise<void> {
  const cooldownKeys = MANUAL_COOLDOWN_ACTIONS.map((actionType) =>
    buildCooldownKey({ playerId, actionType })
  );

  try {
    await redisClient.eval(
      CAP_COOLDOWNS_SCRIPT,
      1 + cooldownKeys.length,
      AUTO_GOAL_SCHEDULE_KEY,
      ...cooldownKeys,
      playerId,
      String(env.COOLDOWN_VIP_SECONDS),
      String(getNextAutoGoalTimestamp(Date.now(), env.COOLDOWN_VIP_SECONDS))
    );
  } catch (error) {
    console.error(`Failed to cap cooldowns for VIP player ${playerId}`, error);
  }
}

interface CapCooldownsIfVipWasActivatedProps {
  playerId: string;
  appliedCooldownTtlInSeconds: number;
}

// Call after writing a cooldown to Redis. The VIP may have been activated (and the cooldowns capped)
// between reading the player and writing the cooldown, which would leave a standard cooldown behind.
export async function capCooldownsIfVipWasActivated({
  playerId,
  appliedCooldownTtlInSeconds,
}: CapCooldownsIfVipWasActivatedProps): Promise<void> {
  if (appliedCooldownTtlInSeconds <= env.COOLDOWN_VIP_SECONDS) {
    return;
  }

  try {
    const player = await getPlayerById({ db, playerId });

    if (player && isVipActive(player.vipExpiresAt, new Date())) {
      await capCooldownsForActiveVip(playerId);
    }
  } catch (error) {
    console.error(`Failed to check VIP after applying cooldown for player ${playerId}`, error);
  }
}

export async function startGameplayPresence(playerId: string): Promise<void> {
  const player = await getPlayerById({ db, playerId });

  if (!player) {
    throw new Error("Player not found to create gameplay session.");
  }

  const cooldownTtlInSeconds = resolveCooldownTtlInSeconds(player.vipExpiresAt, new Date());
  const currentTimestamp = Date.now();
  const nextAutoGoalTimestamp = getNextAutoGoalTimestamp(currentTimestamp, cooldownTtlInSeconds);

  // One transaction, so the player is never online without the schedule and the manual cooldowns
  const presenceTransaction = redisClient
    .multi()
    .zadd(GAMEPLAY_ONLINE_PLAYERS_KEY, currentTimestamp, playerId)
    .zadd(AUTO_GOAL_SCHEDULE_KEY, "NX", nextAutoGoalTimestamp, playerId);

  for (const actionType of MANUAL_COOLDOWN_ACTIONS) {
    presenceTransaction.set(
      buildCooldownKey({ playerId, actionType }),
      "init",
      "EX",
      cooldownTtlInSeconds,
      "NX"
    );
  }

  await presenceTransaction.exec();
  await capCooldownsIfVipWasActivated({
    playerId,
    appliedCooldownTtlInSeconds: cooldownTtlInSeconds,
  });
}

export async function refreshGameplayPresence(playerId: string): Promise<void> {
  // XX: only refresh present players. Adding the player here, before the restore below succeeds, would
  // leave them online without cooldowns, and the next heartbeat would no longer see them as missing.
  const refreshedPlayersCount = await redisClient.zadd(
    GAMEPLAY_ONLINE_PLAYERS_KEY,
    "XX",
    "CH",
    Date.now(),
    playerId
  );

  if (refreshedPlayersCount > 0) {
    return;
  }

  // Zero also means "score unchanged" (two heartbeats in the same millisecond)
  const lastSeen = await redisClient.zscore(GAMEPLAY_ONLINE_PLAYERS_KEY, playerId);

  if (lastSeen !== null) {
    return;
  }

  try {
    await startGameplayPresence(playerId);
  } catch (error) {
    // The player stays out of the online set, so the next heartbeat tries again
    console.error(`Failed to restore gameplay presence for player ${playerId}`, error);
  }
}

export async function clearGameplayPresence(playerId: string): Promise<void> {
  const cooldownKeys = MANUAL_COOLDOWN_ACTIONS.map((actionType) =>
    buildCooldownKey({ playerId, actionType })
  );

  await redisClient
    .multi()
    .zrem(GAMEPLAY_ONLINE_PLAYERS_KEY, playerId)
    .zrem(AUTO_GOAL_SCHEDULE_KEY, playerId)
    .del(...cooldownKeys)
    .exec();
}

export async function cleanupOfflinePresenceAtomically(now: number): Promise<string[]> {
  const cutoffTimestamp = now - env.ONLINE_WINDOW_MS;

  try {
    const removedPlayerIds = await redisClient.eval(
      CLEANUP_OFFLINE_PRESENCE_SCRIPT,
      2,
      GAMEPLAY_ONLINE_PLAYERS_KEY,
      AUTO_GOAL_SCHEDULE_KEY,
      String(cutoffTimestamp),
      String(PRESENCE_CLEANUP_COOLDOWN_ACTIONS.length),
      ...PRESENCE_CLEANUP_COOLDOWN_ACTIONS
    );

    return Array.isArray(removedPlayerIds)
      ? removedPlayerIds.filter((playerId): playerId is string => typeof playerId === "string")
      : [];
  } catch (error) {
    console.error("Failed to cleanup offline presence atomically", error);
    return [];
  }
}

export async function isPlayerOffline(
  playerId: string,
  now: number = Date.now()
): Promise<boolean> {
  const lastSeen = await redisClient.zscore(GAMEPLAY_ONLINE_PLAYERS_KEY, playerId);

  if (!lastSeen) {
    return true;
  }

  const lastSeenTimestamp = Number(lastSeen);

  if (!isFiniteNumber(lastSeenTimestamp)) {
    return true;
  }

  return lastSeenTimestamp < now - env.ONLINE_WINDOW_MS;
}

export async function getOnlinePlayersCount(now: number = Date.now()): Promise<number> {
  try {
    const minScore = now - env.ONLINE_WINDOW_MS;
    const count = await redisClient.zcount(GAMEPLAY_ONLINE_PLAYERS_KEY, minScore, "+inf");
    return count;
  } catch (error) {
    console.error("Failed to load online players count", error);
    return 0;
  }
}

export async function getCachedOnlinePlayersCount(): Promise<number> {
  try {
    const cachedValue = await redisClient.get(ONLINE_PLAYERS_COUNT_CACHE_KEY);

    if (!cachedValue) {
      return 0;
    }

    const count = Number(cachedValue);
    return Number.isFinite(count) ? count : 0;
  } catch (error) {
    console.error("Failed to load cached online players count", error);
    return 0;
  }
}
