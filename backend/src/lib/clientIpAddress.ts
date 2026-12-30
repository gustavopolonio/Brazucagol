import { isIP } from "node:net";
import { type FastifyRequest } from "fastify";

/**
 * Internal header that gives Better Auth the client IP, used by its rate limit. Better Auth cannot know
 * which proxies are trusted, so it never reads `X-Forwarded-For`: the auth route always sets this header
 * itself, from the address that Fastify found with `trustProxy`.
 */
export const CLIENT_IP_ADDRESS_HEADER = "x-brazucagol-client-ip";

// Better Auth does not limit requests without a valid IP, so the ones without an address share this one
const UNKNOWN_IP_ADDRESS = "0.0.0.0";

export function getClientIpAddress(request: FastifyRequest): string {
  const validIpAddress = [request.ip, request.socket.remoteAddress].find(
    (ipAddress) => ipAddress !== undefined && isIP(ipAddress) !== 0
  );

  // An IPv6 zone (`fe80::1%en0`) is not valid for Better Auth
  return validIpAddress?.split("%")[0] ?? UNKNOWN_IP_ADDRESS;
}
