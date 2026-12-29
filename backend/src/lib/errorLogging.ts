export interface LoggableError {
  name: string;
  message: string;
  code?: string;
  stack?: string;
  cause?: LoggableError;
}

function redactSensitiveValues(text: string): string {
  return (
    text
      // Drizzle appends every query parameter (session tokens, emails, ...) to the error message.
      .replace(/\nparams: [\s\S]*/, "\nparams: [redacted]")
      .replace(/(session_token=)[^\s;"']+/gi, "$1[redacted]")
      .replace(/(bearer\s+)[^\s"']+/gi, "$1[redacted]")
  );
}

function getStackFrames(error: Error): string | undefined {
  if (!error.stack) {
    return undefined;
  }

  // The stack starts with the raw message, which may contain sensitive values. Keep only the frames.
  const messageIndex = error.stack.indexOf(error.message);

  if (messageIndex === -1) {
    return undefined;
  }

  return error.stack.slice(messageIndex + error.message.length).trim();
}

/**
 * Picks the error fields that are safe to log. Logging the raw error would also print its extra
 * properties, such as the query parameters of a database error.
 */
export function toLoggableError(error: unknown): LoggableError {
  if (!(error instanceof Error)) {
    return { name: "NonError", message: redactSensitiveValues(String(error)) };
  }

  const { code, cause } = error as Error & { code?: unknown; cause?: unknown };

  return {
    name: error.name,
    message: redactSensitiveValues(error.message),
    code: typeof code === "string" ? code : undefined,
    stack: getStackFrames(error),
    cause: cause instanceof Error ? toLoggableError(cause) : undefined,
  };
}

/**
 * One text with the name and message of the error and of its causes, without stack or query
 * parameters. The causes matter because Drizzle hides the database error behind "Failed query".
 */
export function describeErrorForLog(error: unknown): string {
  const descriptions: string[] = [];
  let currentError: LoggableError | undefined = toLoggableError(error);

  while (currentError) {
    // A refused connection has an empty message, only the code tells what happened.
    descriptions.push(
      `${currentError.name}: ${currentError.message || (currentError.code ?? "no message")}`
    );
    currentError = currentError.cause;
  }

  return descriptions.join(" | cause: ");
}
