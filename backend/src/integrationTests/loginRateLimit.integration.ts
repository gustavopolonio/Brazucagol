import { useIntegrationServices } from "@/integrationTests/services";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createInterface } from "node:readline";
import { type Readable } from "node:stream";
import { test } from "node:test";
import { env } from "@/env";
import { CLIENT_IP_ADDRESS_HEADER } from "@/lib/clientIpAddress";

const NOW = new Date("2026-03-10T15:30:00.000Z");
const LISTENING_LOG = /Server listening at (http:\/\/127\.0\.0\.1:\d+)/;
// Default of Better Auth for the sign-in routes: 3 requests in 10 seconds
const ALLOWED_THEN_LIMITED = [200, 200, 200, 429];
const CLIENT_IP_ADDRESS = "198.51.100.1";
const OTHER_CLIENT_IP_ADDRESS = "198.51.100.2";
const SPOOFED_IP_ADDRESSES = ["203.0.113.1", "203.0.113.2", "203.0.113.3", "203.0.113.4"];

useIntegrationServices({ now: NOW });

async function waitForApiUrl(output: Readable): Promise<string> {
  for await (const line of createInterface({ input: output })) {
    const apiUrl = line.match(LISTENING_LOG)?.[1];

    if (apiUrl) {
      return apiUrl;
    }
  }

  throw new Error("The API stopped before listening.");
}

/** The rate limit only exists in production, so the real API runs in its own process, as in production. */
async function withProductionApi(
  trustedProxies: string,
  useApi: (apiUrl: string) => Promise<void>
): Promise<void> {
  const api = spawn(process.execPath, ["--import", "tsx", "src/app.ts"], {
    env: { ...process.env, NODE_ENV: "production", PORT: "0", TRUSTED_PROXIES: trustedProxies },
    stdio: ["ignore", "pipe", "inherit"],
  });
  const apiExit = once(api, "exit");

  try {
    const apiUrl = await waitForApiUrl(api.stdout);
    api.stdout.resume();
    await useApi(apiUrl);
  } finally {
    api.kill();
    await apiExit;
  }
}

async function startLogin(apiUrl: string, headers: Record<string, string>): Promise<number> {
  const response = await fetch(`${apiUrl}/api/auth/sign-in/social`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: env.CLIENT_URL, ...headers },
    body: JSON.stringify({ provider: "google", callbackURL: env.CLIENT_URL }),
  });
  await response.text();

  return response.status;
}

async function startLogins(
  apiUrl: string,
  headersOfRequests: Record<string, string>[]
): Promise<number[]> {
  const statuses: number[] = [];

  for (const headers of headersOfRequests) {
    statuses.push(await startLogin(apiUrl, headers));
  }

  return statuses;
}

test("behind a trusted proxy, each client has its own limit, whatever it sends", async () => {
  await withProductionApi("127.0.0.1", async (apiUrl) => {
    // The proxy adds the real client after what the client sent
    const statuses = await startLogins(
      apiUrl,
      SPOOFED_IP_ADDRESSES.map((spoofedIpAddress) => ({
        "x-forwarded-for": `${spoofedIpAddress}, ${CLIENT_IP_ADDRESS}`,
        [CLIENT_IP_ADDRESS_HEADER]: spoofedIpAddress,
      }))
    );

    assert.deepEqual(statuses, ALLOWED_THEN_LIMITED);
    assert.equal(await startLogin(apiUrl, { "x-forwarded-for": CLIENT_IP_ADDRESS }), 429);
    assert.equal(await startLogin(apiUrl, { "x-forwarded-for": OTHER_CLIENT_IP_ADDRESS }), 200);
  });
});

for (const { description, trustedProxies } of [
  { description: "without a proxy", trustedProxies: "" },
  { description: "from an address that is not the trusted proxy", trustedProxies: "192.0.2.1" },
]) {
  test(`${description}, a client that changes the IP headers is still limited`, async () => {
    await withProductionApi(trustedProxies, async (apiUrl) => {
      const statuses = await startLogins(
        apiUrl,
        SPOOFED_IP_ADDRESSES.map((spoofedIpAddress) => ({
          "x-forwarded-for": spoofedIpAddress,
          "x-real-ip": spoofedIpAddress,
          [CLIENT_IP_ADDRESS_HEADER]: spoofedIpAddress,
        }))
      );

      assert.deepEqual(statuses, ALLOWED_THEN_LIMITED);
    });
  });
}
