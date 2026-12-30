import assert from "node:assert/strict";
import { after, before, beforeEach, mock, test } from "node:test";
import { memoryAdapter } from "better-auth/adapters/memory";
import Fastify, { type FastifyInstance } from "fastify";
import { createModuleMocker } from "../testSupport/mockModule";

const CLIENT_URL = "https://app.test";
const API_URL = "https://api.test";
const LOGIN_PAGE_URL = `${CLIENT_URL}/entrar`;
const CALLBACK_URL = `${CLIENT_URL}/noticias?pagina=2`;

type MemoryTable = Record<string, unknown>[];

const memoryDatabase: Record<string, MemoryTable> = {};
const originalFetch = globalThis.fetch;
let isGoogleRefusingTheCode: boolean;
let googleProfile: Record<string, unknown>;
let fastify: FastifyInstance;

// The real route and the real Better Auth configuration run. Only the database and Google are fakes.
before(async () => {
  const mockModule = createModuleMocker(import.meta.url);

  mockModule("../env/index.ts", {
    env: {
      BETTER_AUTH_URL: API_URL,
      CLIENT_URL,
      GOOGLE_CLIENT_ID: "test-client",
      GOOGLE_CLIENT_SECRET: "test-secret",
    },
  });
  mockModule("../lib/drizzle.ts", { db: {} });
  mockModule("../repositories/playerRepository.ts", { getPlayerIdByUserId: async () => null });
  mockModule("../services/gameplayPresence.ts", { endGameplayOnLogout: async () => undefined });
  mock.module("better-auth/adapters/drizzle", {
    namedExports: { drizzleAdapter: () => memoryAdapter(memoryDatabase) },
  });
  process.env.BETTER_AUTH_SECRET = "unit-tests-secret-unit-tests-secret";

  globalThis.fetch = async () => {
    if (isGoogleRefusingTheCode) {
      return Response.json({ error: "invalid_grant" }, { status: 400 });
    }

    const payload = Buffer.from(JSON.stringify(googleProfile)).toString("base64url");
    const header = Buffer.from(JSON.stringify({ alg: "none" })).toString("base64url");

    return Response.json({ access_token: "access", id_token: `${header}.${payload}.signature` });
  };

  const { authRoutes } = await import("./auth");
  fastify = Fastify();
  await fastify.register(authRoutes);
});

beforeEach(() => {
  Object.assign(memoryDatabase, { user: [], session: [], account: [], verification: [] });
  isGoogleRefusingTheCode = false;
  googleProfile = {
    sub: "google-1",
    email: "player@app.test",
    email_verified: true,
    name: "Player",
  };
});

after(async () => {
  globalThis.fetch = originalFetch;
  await fastify.close();
});

async function startLogin(body: Record<string, unknown> = {}) {
  const response = await fastify.inject({
    method: "POST",
    url: "/api/auth/sign-in/social",
    headers: { origin: CLIENT_URL },
    payload: { provider: "google", callbackURL: CALLBACK_URL, ...body },
  });
  assert.equal(response.statusCode, 200, response.body);

  return {
    state: new URL(response.json().url).searchParams.get("state") ?? "",
    cookies: Object.fromEntries(response.cookies.map(({ name, value }) => [name, value])),
  };
}

function openCallback(parameters: Record<string, string>, cookies: Record<string, string> = {}) {
  return fastify.inject({
    method: "GET",
    url: `/api/auth/callback/google?${new URLSearchParams(parameters)}`,
    cookies,
  });
}

function assertLoginFailure(
  response: Awaited<ReturnType<typeof openCallback>>,
  errorCode: string
): void {
  assert.equal(response.statusCode, 302);
  assert.equal(response.headers.location, `${LOGIN_PAGE_URL}?error=${errorCode}`);
  assert.equal(response.body, "");
}

test("a login that works still comes back to the screen that the user wanted", async () => {
  for (const callbackURL of [CALLBACK_URL, LOGIN_PAGE_URL, `${LOGIN_PAGE_URL}?aba=1`]) {
    const { cookies, state } = await startLogin({ callbackURL });
    const response = await openCallback({ code: "code", state }, cookies);

    assert.equal(response.statusCode, 302);
    assert.equal(response.headers.location, callbackURL);
    assert.ok(response.cookies.some(({ name, value }) => name.endsWith("session_token") && value));
  }
});

test("a cancelled login ends on the login page, without the description of Google", async () => {
  const { cookies, state } = await startLogin();
  const response = await openCallback(
    { error: "access_denied", error_description: "The user denied", state },
    cookies
  );

  assertLoginFailure(response, "access_denied");
});

test("the request cannot choose where a failed login ends", async () => {
  for (const errorCallbackURL of [`${CLIENT_URL}/perfil`, "/perfil"]) {
    const { cookies, state } = await startLogin({ errorCallbackURL });
    const response = await openCallback({ error: "access_denied", state }, cookies);

    assertLoginFailure(response, "access_denied");
  }

  const refusedResponse = await fastify.inject({
    method: "POST",
    url: "/api/auth/sign-in/social",
    headers: { origin: CLIENT_URL },
    payload: { provider: "google", errorCallbackURL: "https://other.test/entrar" },
  });
  assert.equal(refusedResponse.statusCode, 403);

  const forgedHostResponse = await fastify.inject({
    method: "GET",
    url: "/api/auth/callback/google?state=unknown&code=code",
    headers: {
      host: "other.test",
      "x-forwarded-host": "other.test",
      referer: "https://other.test",
    },
  });
  assertLoginFailure(forgedHostResponse, "please_restart_the_process");
});

test("an expired, reused or foreign attempt ends on the login page", async () => {
  const reusedLogin = await startLogin();
  await openCallback({ code: "code", state: reusedLogin.state }, reusedLogin.cookies);
  assertLoginFailure(
    await openCallback({ code: "code", state: reusedLogin.state }, reusedLogin.cookies),
    "please_restart_the_process"
  );

  const foreignLogin = await startLogin();
  assertLoginFailure(
    await openCallback({ code: "code", state: foreignLogin.state }),
    "state_mismatch"
  );

  const expiredLogin = await startLogin();
  const verification = memoryDatabase.verification.find(
    ({ identifier }) => identifier === expiredLogin.state
  );
  assert.ok(verification);
  verification.value = JSON.stringify({ ...JSON.parse(String(verification.value)), expiresAt: 1 });
  assertLoginFailure(
    await openCallback({ code: "code", state: expiredLogin.state }, expiredLogin.cookies),
    "please_restart_the_process"
  );
});

test("a callback without a state has the code in `error`", async () => {
  assertLoginFailure(await openCallback({ code: "code" }), "state_not_found");
});

test("the failures after Google answers end on the login page", async () => {
  isGoogleRefusingTheCode = true;
  const refusedLogin = await startLogin();
  assertLoginFailure(
    await openCallback({ code: "code", state: refusedLogin.state }, refusedLogin.cookies),
    "invalid_code"
  );

  isGoogleRefusingTheCode = false;
  googleProfile = { ...googleProfile, email: undefined };
  const loginWithoutEmail = await startLogin();
  assertLoginFailure(
    await openCallback({ code: "code", state: loginWithoutEmail.state }, loginWithoutEmail.cookies),
    "email_not_found"
  );
});

test("an error of the server ends on the login page, without its message", async () => {
  const { cookies, state } = await startLogin();
  delete memoryDatabase.verification;

  assertLoginFailure(await openCallback({ code: "code", state }, cookies), "unknown_error");
});

test("a text that is not a code is not passed on", async () => {
  for (const error of ["Failed to create user", "<b>x</b>", "a".repeat(65), ""]) {
    const response = await fastify.inject({
      method: "GET",
      url: `/api/auth/error?${new URLSearchParams({ error, error_description: "secret" })}`,
    });

    assertLoginFailure(response, "unknown_error");
  }
});

test("the other auth routes keep their errors", async () => {
  const response = await fastify.inject({
    method: "POST",
    url: "/api/auth/sign-in/social",
    headers: { origin: CLIENT_URL },
    payload: { provider: "unknown" },
  });

  assert.ok(response.statusCode >= 400);
  assert.equal(response.headers.location, undefined);
});
