const THROWAWAY_DATABASE_PREFIX = "throwaway_";
const LOCAL_HOSTNAMES = ["127.0.0.1", "localhost"];
const DEFAULT_REDIS_PORT = "6379";

interface ThrowawayServiceUrls {
  databaseUrl: string | undefined;
  redisUrl: string | undefined;
}

// The tests erase the database and the Redis they use, so only services created for them are accepted.
// The parameters of the URLs can replace the host, so none is accepted. The error never prints the URLs,
// which may have a password.
export function assertThrowawayServices({ databaseUrl, redisUrl }: ThrowawayServiceUrls): void {
  if (!databaseUrl || !redisUrl) {
    throw new Error("Refused: set DATABASE_URL and REDIS_URL on the command (see README.md).");
  }

  const database = new URL(databaseUrl);
  const redis = new URL(redisUrl);

  if (
    !["postgres:", "postgresql:"].includes(database.protocol) ||
    !LOCAL_HOSTNAMES.includes(database.hostname) ||
    !database.pathname.startsWith(`/${THROWAWAY_DATABASE_PREFIX}`) ||
    database.search ||
    database.hash
  ) {
    throw new Error(
      `Refused: DATABASE_URL must be a local database named ${THROWAWAY_DATABASE_PREFIX}*, without parameters.`
    );
  }

  if (
    redis.protocol !== "redis:" ||
    !LOCAL_HOSTNAMES.includes(redis.hostname) ||
    !redis.port ||
    redis.port === DEFAULT_REDIS_PORT ||
    redis.search ||
    redis.hash
  ) {
    throw new Error(
      `Refused: REDIS_URL must be a local Redis on a port other than ${DEFAULT_REDIS_PORT}, without parameters.`
    );
  }
}

// Every value the tests depend on is set here, so the shell cannot change their result
const TEST_ENVIRONMENT = {
  // `@/env` loads the .env file with dotenv: this path keeps it from being read
  DOTENV_CONFIG_PATH: "no-env-file-in-integration-tests",
  DOTENV_CONFIG_QUIET: "true",
  NODE_ENV: "test",
  HOST: "127.0.0.1",
  CLIENT_URL: "http://localhost:3000",
  BETTER_AUTH_SECRET: "integration-tests-secret-integration-tests",
  BETTER_AUTH_URL: "http://localhost:3333",
  GOOGLE_CLIENT_ID: "unused",
  GOOGLE_CLIENT_SECRET: "unused",
  INFINITEPAY_HANDLE: "throwaway-handle",
  // https because some tests start the API in production mode. Nothing calls them: the `.test` domain
  // does not exist, and the tests of the payments replace `fetch`.
  INFINITEPAY_CHECKOUT_WEBHOOK_URL: "https://api.throwaway.test/payments/infinitepay/webhook",
  INFINITEPAY_CHECKOUT_REDIRECT_URL: "https://app.throwaway.test/loja",
  INFINITEPAY_API_BASE_URL: "https://infinitepay.throwaway.test",
  INFINITEPAY_WEBHOOK_SECRET: "integration-tests-webhook-secret-integration-tests",
  INFINITEPAY_API_KEY: "",
  COOLDOWN_STANDARD_SECONDS: "600",
  COOLDOWN_VIP_SECONDS: "300",
  AUTO_GOAL_RETRY_DELAY_MS: "10000",
  AUTO_GOAL_NO_MATCH_RETRY_DELAY_MS: "30000",
  ONLINE_WINDOW_MS: "60000",
  HOUR_LEADERBOARD_TTL_SECONDS: "7200",
  ROUND_LEADERBOARD_TTL_SECONDS: "604800",
  GOAL_PROBABILITY_PENALTY: "0.8",
  GOAL_PROBABILITY_FREE_KICK: "0.5",
  GOAL_PROBABILITY_TRAIL: "0.3",
};

export function applyIntegrationTestEnvironment(): void {
  assertThrowawayServices({
    databaseUrl: process.env.DATABASE_URL,
    redisUrl: process.env.REDIS_URL,
  });
  Object.assign(process.env, TEST_ENVIRONMENT);
}
