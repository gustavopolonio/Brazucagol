import { type FastifyRequest } from "fastify";
import { auth } from "@/lib/auth";

export async function getRequestSession(request: FastifyRequest) {
  const headers = new Headers();

  for (const [key, value] of Object.entries(request.headers)) {
    if (Array.isArray(value)) {
      value.forEach((headerValue) => headers.append(key, headerValue));
    } else if (value !== undefined) {
      headers.append(key, value);
    }
  }

  return auth.api.getSession({ headers });
}
