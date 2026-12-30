import assert from "node:assert/strict";
import { test } from "node:test";
import Fastify from "fastify";
import { getClientIpAddress } from "@/lib/clientIpAddress";

const PROXY_IP_ADDRESS = "10.0.0.1";
const CLIENT_IP_ADDRESS = "198.51.100.1";

interface ReadClientIpAddressParams {
  remoteAddress: string;
  forwardedFor?: string;
  trustedProxies?: string[];
}

async function readClientIpAddress({
  remoteAddress,
  forwardedFor,
  trustedProxies = [],
}: ReadClientIpAddressParams): Promise<string> {
  const fastify = Fastify({ trustProxy: trustedProxies });
  fastify.get("/", async (request) => getClientIpAddress(request));

  const response = await fastify.inject({
    url: "/",
    remoteAddress,
    headers: forwardedFor === undefined ? {} : { "x-forwarded-for": forwardedFor },
  });

  return response.body;
}

test("a trusted proxy gives the address it received the request from", async () => {
  for (const trustedProxies of [[PROXY_IP_ADDRESS], ["10.0.0.0/8"], ["loopback", "uniquelocal"]]) {
    assert.equal(
      await readClientIpAddress({
        remoteAddress: PROXY_IP_ADDRESS,
        forwardedFor: `203.0.113.50, ${CLIENT_IP_ADDRESS}`,
        trustedProxies,
      }),
      CLIENT_IP_ADDRESS
    );
  }
});

test("X-Forwarded-For is ignored when it does not come from a trusted proxy", async () => {
  for (const trustedProxies of [[], [PROXY_IP_ADDRESS]]) {
    assert.equal(
      await readClientIpAddress({
        remoteAddress: CLIENT_IP_ADDRESS,
        forwardedFor: "203.0.113.50",
        trustedProxies,
      }),
      CLIENT_IP_ADDRESS
    );
  }
});

test("the result is always a valid IP, because Better Auth does not limit without one", async () => {
  assert.equal(
    await readClientIpAddress({
      remoteAddress: PROXY_IP_ADDRESS,
      forwardedFor: "unknown",
      trustedProxies: [PROXY_IP_ADDRESS],
    }),
    PROXY_IP_ADDRESS
  );
  assert.equal(await readClientIpAddress({ remoteAddress: "fe80::1%en0" }), "fe80::1");
  assert.equal(await readClientIpAddress({ remoteAddress: "not-an-ip" }), "0.0.0.0");
});
