import "dotenv/config";
import { z } from "zod";

const envSchema = z.object({
  // env
  NODE_ENV: z.enum(["development", "production", "test"]).default("production"),
  PORT: z.coerce.number().default(3333),

  // Client URL
  CLIENT_URL: z.url(),

  // DB
  DATABASE_URL: z.url(),

  // Redis
  REDIS_URL: z.string().min(1),

  // Auth
  BETTER_AUTH_SECRET: z.string(),
  // Public origin of this API. Required in production (checked below): with https, Better Auth sets the
  // session cookie as `Secure` and with the `__Secure-` prefix.
  BETTER_AUTH_URL: z.url().optional(),
  // Addresses of the proxies in front of this API, the only ones whose `X-Forwarded-For` is believed
  // (see "Reverse proxy" in README.md). Required in production (checked below), empty when there is none.
  TRUSTED_PROXIES: z
    .string()
    .transform((value) =>
      value
        .split(",")
        .map((proxyAddress) => proxyAddress.trim())
        .filter((proxyAddress) => proxyAddress !== "")
    )
    .optional(),

  // Google
  GOOGLE_CLIENT_ID: z.string(),
  GOOGLE_CLIENT_SECRET: z.string(),

  // Payments
  INFINITEPAY_HANDLE: z.string().trim().min(1),
  INFINITEPAY_CHECKOUT_WEBHOOK_URL: z.url(),
  INFINITEPAY_CHECKOUT_REDIRECT_URL: z.url(),
  INFINITEPAY_API_BASE_URL: z.url().default("https://api.infinitepay.io"),

  // Cooldowns
  COOLDOWN_STANDARD_SECONDS: z.coerce.number().int().positive().default(600), // 10 min
  COOLDOWN_VIP_SECONDS: z.coerce.number().int().positive().default(300), // 5 min

  // Workers
  MATCH_LIFECYCLE_WORKER_INTERVAL_MS: z.coerce.number().default(30000), // 30 sec
  AUTO_GOAL_WORKER_INTERVAL_MS: z.coerce.number().default(2000), // 2 sec
  AUTO_GOAL_RETRY_DELAY_MS: z.coerce.number().int().positive().default(10000), // 10 sec
  AUTO_GOAL_NO_MATCH_RETRY_DELAY_MS: z.coerce.number().int().positive().default(30000), // 30 sec
  PRESENCE_CLEANUP_INTERVAL_MS: z.coerce.number().default(60000), // 60 sec
  LEADERBOARD_SNAPSHOT_INTERVAL_MS: z.coerce.number().default(10000), // 10 sec
  SEASON_LEADERBOARD_REWARD_WORKER_INTERVAL_MS: z.coerce.number().default(60000), // 60 sec
  SEASON_ROLLOVER_WORKER_INTERVAL_MS: z.coerce.number().default(60000), // 60 sec
  ONLINE_PLAYERS_COUNT_INTERVAL_MS: z.coerce.number().default(60000), // 60 sec
  ONLINE_WINDOW_MS: z.coerce.number().int().positive().default(60000), // 60 sec
  PRESIDENT_ACTIVITY_WORKER_INTERVAL_MS: z.coerce.number().default(86400000), // 1 day
  TRANSFER_PROPOSAL_EXPIRATION_WORKER_INTERVAL_MS: z.coerce.number().default(3600000), // 1 hour
  NEWS_PUBLICATION_WORKER_INTERVAL_MS: z.coerce.number().default(10000), // 10 sec

  // Leaderboard TTLs (history window)
  HOUR_LEADERBOARD_TTL_SECONDS: z.coerce.number().int().positive().default(7200), // 2 hours
  ROUND_LEADERBOARD_TTL_SECONDS: z.coerce.number().int().positive().default(604800), // 7 days

  // Probabilities
  GOAL_PROBABILITY_PENALTY: z.coerce.number().min(0).max(1),
  GOAL_PROBABILITY_FREE_KICK: z.coerce.number().min(0).max(1),
  GOAL_PROBABILITY_TRAIL: z.coerce.number().min(0).max(1),
});

const _env = envSchema
  .refine(({ NODE_ENV, BETTER_AUTH_URL }) => NODE_ENV !== "production" || BETTER_AUTH_URL, {
    path: ["BETTER_AUTH_URL"],
    message: "Required when NODE_ENV is production",
  })
  .refine(({ NODE_ENV, TRUSTED_PROXIES }) => NODE_ENV !== "production" || TRUSTED_PROXIES, {
    path: ["TRUSTED_PROXIES"],
    message: "Required when NODE_ENV is production (empty when there is no proxy)",
  })
  .safeParse(process.env);

if (!_env.success) {
  console.error("Invalid environment variables", _env.error.format());
  throw new Error("Invalid environment variables");
}

export const env = _env.data;
