import { STATUS_CODES } from "node:http";
import { FastifyReply, FastifyRequest } from "fastify";
import { ZodError } from "zod";
import { toLoggableError } from "@/lib/errorLogging";

function getClientErrorStatusCode(error: unknown): number | null {
  if (!(error instanceof Error)) {
    return null;
  }

  const { statusCode } = error as Error & { statusCode?: unknown };

  if (typeof statusCode !== "number" || !(statusCode >= 400 && statusCode < 500)) {
    return null;
  }

  return statusCode;
}

export function errorHandler(error: unknown, request: FastifyRequest, reply: FastifyReply) {
  if (error instanceof ZodError) {
    request.log.info({ error: toLoggableError(error) }, "Request validation failed");

    return reply.status(400).send({
      error: "ValidationError",
      message: "Invalid request data",
      issues: error.issues.map((issue) => ({
        path: issue.path.join("."),
        message: issue.message,
      })),
    });
  }

  const clientErrorStatusCode = getClientErrorStatusCode(error);

  if (clientErrorStatusCode !== null) {
    request.log.info({ error: toLoggableError(error) }, "Request rejected");

    return reply.status(clientErrorStatusCode).send({
      error: STATUS_CODES[clientErrorStatusCode] ?? "ClientError",
      message: (error as Error).message,
    });
  }

  request.log.error({ error: toLoggableError(error) }, "Unexpected request error");

  return reply.status(500).send({
    error: "InternalServerError",
    message: "Unexpected error",
  });
}
