import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { type env } from "@/env";

const REQUIRED_VARIABLES = {
  // `@/env` loads the .env file with dotenv: this path keeps it from being read
  DOTENV_CONFIG_PATH: "no-env-file-in-unit-tests",
  DOTENV_CONFIG_QUIET: "true",
  CLIENT_URL: "https://app.test",
  DATABASE_URL: "postgresql://database.test/unused",
  REDIS_URL: "redis://redis.test",
  BETTER_AUTH_SECRET: "unused",
  BETTER_AUTH_URL: "https://api.test",
  GOOGLE_CLIENT_ID: "unused",
  GOOGLE_CLIENT_SECRET: "unused",
  INFINITEPAY_HANDLE: "unused",
  INFINITEPAY_CHECKOUT_WEBHOOK_URL: "https://api.test/unused",
  INFINITEPAY_CHECKOUT_REDIRECT_URL: "https://app.test/unused",
  INFINITEPAY_WEBHOOK_SECRET: "unit-tests-webhook-secret-unit-tests",
  GOAL_PROBABILITY_PENALTY: "0.8",
  GOAL_PROBABILITY_FREE_KICK: "0.5",
  GOAL_PROBABILITY_TRAIL: "0.3",
};

let loadCount = 0;

/** Loads `@/env` again, as when a process starts, with only these variables. */
async function loadEnvironment(variables: Record<string, string>): Promise<typeof env> {
  process.env = { ...REQUIRED_VARIABLES, ...variables };
  loadCount += 1;

  return (await import(`./index.ts?load=${loadCount}`)).env;
}

/** The names of the variables that keep the process from starting. */
async function loadInvalidVariableNames(variables: Record<string, string>): Promise<string[]> {
  const consoleError = mock.method(console, "error", () => undefined);

  try {
    await assert.rejects(loadEnvironment(variables), /Invalid environment variables/);
    const [, formattedError] = consoleError.mock.calls[0].arguments;

    return Object.keys(formattedError).filter((key) => key !== "_errors");
  } finally {
    consoleError.mock.restore();
  }
}

test("TRUSTED_PROXIES accepts IPs, ranges and the names of networks", async () => {
  for (const { value, trustedProxies } of [
    { value: "", trustedProxies: [] },
    { value: "10.0.0.5", trustedProxies: ["10.0.0.5"] },
    { value: "10.0.0.0/8, 2001:db8::/32,", trustedProxies: ["10.0.0.0/8", "2001:db8::/32"] },
    { value: "::1,::ffff:10.0.0.5", trustedProxies: ["::1", "::ffff:10.0.0.5"] },
    {
      value: "loopback,linklocal,uniquelocal",
      trustedProxies: ["loopback", "linklocal", "uniquelocal"],
    },
  ]) {
    const { TRUSTED_PROXIES } = await loadEnvironment({ TRUSTED_PROXIES: value });

    assert.deepEqual(TRUSTED_PROXIES, trustedProxies);
  }
});

test("TRUSTED_PROXIES refuses a number of proxies and everything else that is not an address", async () => {
  for (const value of ["1", "0", "loopback,2", "1/8", "0x1", "10.1", "true", "proxy.test"]) {
    assert.deepEqual(
      await loadInvalidVariableNames({ TRUSTED_PROXIES: value }),
      ["TRUSTED_PROXIES"],
      value
    );
  }
});

test("TRUSTED_PROXIES is required in production, also when NODE_ENV is not set", async () => {
  for (const variables of [{}, { NODE_ENV: "production" }]) {
    assert.deepEqual(await loadInvalidVariableNames(variables), ["TRUSTED_PROXIES"]);
  }

  assert.equal((await loadEnvironment({ NODE_ENV: "development" })).TRUSTED_PROXIES, undefined);
  assert.equal((await loadEnvironment({ TRUSTED_PROXIES: "" })).NODE_ENV, "production");
});

test("HOST is localhost unless an IP is set", async () => {
  assert.equal((await loadEnvironment({ TRUSTED_PROXIES: "" })).HOST, "localhost");

  for (const host of ["localhost", "127.0.0.1", "10.0.0.4", "0.0.0.0", "::"]) {
    assert.equal((await loadEnvironment({ TRUSTED_PROXIES: "", HOST: host })).HOST, host);
  }
});

test("HOST refuses everything else, as the values that would listen on every network by mistake", async () => {
  for (const host of ["", " ", "0", "1", "true", "api.test", "10.0.0.4:3333"]) {
    assert.deepEqual(
      await loadInvalidVariableNames({ TRUSTED_PROXIES: "", HOST: host }),
      ["HOST"],
      host
    );
  }
});

test("the payments need https in production and a webhook secret that cannot be guessed", async () => {
  for (const [variableName, value] of [
    ["INFINITEPAY_CHECKOUT_WEBHOOK_URL", "http://api.test/webhook"],
    ["INFINITEPAY_CHECKOUT_REDIRECT_URL", "http://app.test/loja"],
    ["INFINITEPAY_API_BASE_URL", "http://provider.test"],
    ["INFINITEPAY_WEBHOOK_SECRET", ""],
    ["INFINITEPAY_WEBHOOK_SECRET", "short"],
    ["INFINITEPAY_HANDLE", " "],
  ]) {
    assert.deepEqual(
      await loadInvalidVariableNames({ TRUSTED_PROXIES: "", [variableName]: value }),
      [variableName]
    );
  }

  const developmentEnvironment = await loadEnvironment({
    NODE_ENV: "development",
    INFINITEPAY_CHECKOUT_WEBHOOK_URL: "http://localhost:3333/webhook",
    INFINITEPAY_API_KEY: "",
  });
  assert.equal(developmentEnvironment.INFINITEPAY_API_KEY, undefined);
});
